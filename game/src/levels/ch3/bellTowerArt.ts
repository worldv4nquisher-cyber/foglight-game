import * as THREE from 'three';
import type { AssetLoader } from '@/assets/AssetLoader';
import { manifest } from '@/assets/manifest';
import { disposeObject3D } from '@/core/dispose';
import { enableVerticalCutaway } from '@/render/occlusionCutaway';
import { SKY_CLOUDS_KEY } from '@/world/SkyDome';
import { Water } from '@/world/Water';
import {
  BASE_MIRROR_POS,
  BELL_TILT_JAMMED,
  BELL_WINCH_POS,
  EAST_WINDOW_LIGHT,
  IGNITION_LEVER_POS,
  LANTERN_CENTER,
  MAIN_BELL_PIVOT,
  NORTH_MIRROR_POS,
  SHAFT_BASE_POINT,
  SOUTH_MIRROR_POS,
  WELL_SLUICE_POS,
  type BellTowerPuzzles,
} from './bellTower';
import { getCh3Material, getSoftMistTexture } from './ch3Materials';
import { TOWER_CENTER, type Point } from './layout';

export const BELL_TOWER_ART_ENTRIES = manifest.filter(
  ({ key }) =>
    key.startsWith('char-xi')
    || key.startsWith('tex-xi')
    || key === SKY_CLOUDS_KEY
    || key === 'amb-wind-soft'
    || key === 'amb-waves-crash'
    || key === 'amb-wind-tower'
    || key === 'amb-water-in-tower'
    || key === 'sfx-ignite-ready-loop'
    || key === 'sfx-lens-rotate-loop'
    || key === 'sfx-tide-rise'
    || key === 'sfx-tide-fall'
    || key === 'sfx-mirror-click'
    || key === 'sfx-beam-connect'
    || key === 'sfx-tide-bell-clapper'
    || key === 'sfx-tide-bell-ring'
    || key === 'sfx-ignite-lever'
    || key === 'sfx-ignite'
    || key === 'sfx-ignite-fail'
    || key === 'sfx-ignite-ready-pulse',
);

interface MirrorRig {
  group: THREE.Group;
  pivot: THREE.Group;
  plateMat: THREE.MeshStandardMaterial;
  guideMat: THREE.MeshBasicMaterial;
}

interface BeamSegment {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

function makeMirrorRig(pos: Point, guideLength: number, verticalCutaway = false): MirrorRig {
  const group = new THREE.Group();
  group.position.set(pos[0], pos[1], pos[2]);

  const stoneMat = getCh3Material('stone').clone();
  const stoneDarkMat = getCh3Material('stoneDark').clone();
  const bronzeMat = getCh3Material('bronze').clone();
  const bronzeLitMat = getCh3Material('bronzeLit').clone();

  // Stepped octagonal stone base plinth + engraved bronze degree collar (fits strictly inside MIRROR_BODY_RADIUS)
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.54, 0.72, 8), stoneMat);
  base.position.y = 0.36;
  const plinthCap = new THREE.Mesh(new THREE.CylinderGeometry(0.49, 0.46, 0.08, 8), stoneDarkMat);
  plinthCap.position.y = 0.74;
  const dialCollar = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.04, 8, 20), bronzeLitMat);
  dialCollar.rotation.x = Math.PI / 2;
  dialCollar.position.y = 0.8;
  group.add(base, plinthCap, dialCollar);

  // Rotating gimbal pivot
  const pivot = new THREE.Group();
  pivot.position.y = 1.18;
  group.add(pivot);

  const yokeL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.84, 0.1), bronzeMat);
  yokeL.position.set(-0.48, 0, 0);
  const yokeR = yokeL.clone();
  yokeR.position.set(0.48, 0, 0);
  const yokeB = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.1, 0.12), bronzeMat);
  yokeB.position.set(0, -0.4, 0);
  pivot.add(yokeL, yokeR, yokeB);

  const backing = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.78, 0.08), bronzeMat);
  pivot.add(backing);

  const plateMat = new THREE.MeshStandardMaterial({
    color: 0xcfe0e8,
    emissive: 0x4b7488,
    emissiveIntensity: 0.25,
    roughness: 0.14,
    metalness: 0.82,
  });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.66), plateMat);
  plate.position.z = -0.048;
  plate.rotation.y = Math.PI;
  pivot.add(plate);

  // Sightline pointing along -Z in pivot local space (matches aimYaw)
  const guideMat = new THREE.MeshBasicMaterial({
    color: 0xbce6f5,
    transparent: true,
    opacity: 0.16,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const guideGeo = new THREE.CylinderGeometry(0.055, 0.09, guideLength, 8, 1, true);
  guideGeo.rotateX(Math.PI / 2);
  const guide = new THREE.Mesh(guideGeo, guideMat);
  guide.position.set(0, 0, -guideLength * 0.5 - 0.15);
  pivot.add(guide);

  if (verticalCutaway) enableVerticalCutaway(group);
  return { group, pivot, plateMat: plate.material, guideMat };
}

function makeBeamSegment(from: Point, to: Point, radius = 0.11): BeamSegment {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const dir = b.clone().sub(a);
  const len = dir.length();
  const mat = new THREE.MeshBasicMaterial({
    color: 0xd8f1ff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const geo = new THREE.CylinderGeometry(radius, radius, len, 10, 1, true);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return { mesh, mat };
}

export class BellTowerArt {
  readonly root = new THREE.Group();
  private readonly seaWater: Water;
  private readonly wellWater: THREE.Mesh;
  private readonly floatBox: THREE.Group;
  private readonly chainMeshes: THREE.Mesh[] = [];
  private readonly sluiceWheel: THREE.Group;
  private readonly sluiceLamps: THREE.Mesh[] = [];

  private readonly baseMirror: MirrorRig;
  private readonly southMirror: MirrorRig;
  private readonly northMirror: MirrorRig;

  private readonly beamIntake: BeamSegment;
  private readonly beamBaseToShaft: BeamSegment;
  private readonly beamShaftToSouth: BeamSegment;
  private readonly beamSouthToNorth: BeamSegment;
  private readonly beamNorthToBell: BeamSegment;
  private readonly beamBellToLantern: BeamSegment;

  private readonly mainBellPivot: THREE.Group;
  private readonly winchCord: THREE.Mesh;
  private readonly shockRing: THREE.Mesh;
  private readonly shockRingMat: THREE.MeshBasicMaterial;
  private readonly topFogPanels: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; baseY: number; phase: number }> = [];

  private readonly lensCoreMat: THREE.MeshStandardMaterial;
  private readonly leverArm: THREE.Group;
  private readonly leverLampMat: THREE.MeshBasicMaterial;
  private readonly lanternLight: THREE.PointLight;
  private readonly beaconGroup: THREE.Group;
  private readonly beaconMat: THREE.MeshBasicMaterial;
  private readonly distantLightsMat: THREE.MeshBasicMaterial;
  private readonly northSilhouetteMat: THREE.MeshBasicMaterial;

  private time = 0;
  private wheelAngle = 0;

  constructor(_assets: AssetLoader, puzzles: BellTowerPuzzles) {
    const cx = TOWER_CENTER.x;
    const cz = TOWER_CENTER.z;
    const y0 = TOWER_CENTER.baseY; // 11.0

    // 1. Outer animated sea water
    this.seaWater = new Water(760, 48, 0x2a4854, 0.16);
    this.seaWater.position.set(0, 0.35, -55);
    this.root.add(this.seaWater);

    // 2. Level 1 Tidal Counterweight Well (water + floating iron box + chains + sluice wheel)
    const wellWaterMat = new THREE.MeshStandardMaterial({
      color: 0x3b6577,
      roughness: 0.22,
      metalness: 0.18,
      transparent: true,
      opacity: 0.84,
    });
    this.wellWater = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.25, 3.6), wellWaterMat);
    this.wellWater.position.set(cx, puzzles.wellWaterLevel, cz);
    this.root.add(this.wellWater);

    this.floatBox = new THREE.Group();
    this.floatBox.position.set(cx, puzzles.wellWaterLevel + 0.15, cz);
    const ironMat = getCh3Material('iron').clone();
    const rustMat = getCh3Material('beam').clone();
    const boxBody = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.1, 2.35), ironMat);
    const band = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.18, 2.48), rustMat);
    band.position.y = 0.22;
    const bandLow = band.clone();
    bandLow.position.y = -0.25;
    this.floatBox.add(boxBody, band, bandLow);
    // Corner timber bumper fenders & top lifting shackles
    for (const sx of [-1.18, 1.18]) {
      for (const sz of [-1.18, 1.18]) {
        const fender = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.16, 0.18), rustMat);
        fender.position.set(sx, 0, sz);
        this.floatBox.add(fender);
      }
    }
    for (const sx of [-0.95, 0.95]) {
      const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.045, 6, 12), ironMat);
      shackle.position.set(sx, 0.62, 0);
      this.floatBox.add(shackle);
    }
    this.root.add(this.floatBox);

    const chainMat = new THREE.MeshStandardMaterial({ color: 0x32383d, roughness: 0.65, metalness: 0.65 });
    for (const sx of [-0.95, 0.95]) {
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 15.0, 6), chainMat);
      chain.position.set(cx + sx, y0 + 8.5, cz);
      this.root.add(chain);
      this.chainMeshes.push(chain);
    }

    // Sluice control wheel & status lamps at WELL_SLUICE_POS
    const sluicePost = new THREE.Group();
    sluicePost.position.set(WELL_SLUICE_POS[0], WELL_SLUICE_POS[1], WELL_SLUICE_POS[2]);
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x5c666c, roughness: 0.9 });
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.15, 0.45), stoneMat);
    stand.position.y = 0.58;
    sluicePost.add(stand);

    this.sluiceWheel = new THREE.Group();
    this.sluiceWheel.position.set(0, 1.05, 0.28);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.045, 8, 18), ironMat);
    this.sluiceWheel.add(rim);
    for (let i = 0; i < 4; i++) {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.72, 6), ironMat);
      spoke.rotation.z = (i * Math.PI) / 4;
      this.sluiceWheel.add(spoke);
    }
    sluicePost.add(this.sluiceWheel);

    for (let i = 0; i < 2; i++) {
      const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.08, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0x3b484f }),
      );
      lamp.position.set(-0.12 + i * 0.24, 1.24, 0.16);
      sluicePost.add(lamp);
      this.sluiceLamps.push(lamp);
    }
    this.root.add(sluicePost);

    // 3. Three rotatable guide mirrors
    this.baseMirror = makeMirrorRig(BASE_MIRROR_POS, 4.2, true);
    this.baseMirror.pivot.rotation.y = puzzles.baseMirrorYaw;
    this.root.add(this.baseMirror.group);

    this.southMirror = makeMirrorRig(SOUTH_MIRROR_POS, 9.6);
    this.southMirror.pivot.rotation.y = puzzles.southMirrorYaw;
    this.root.add(this.southMirror.group);

    this.northMirror = makeMirrorRig(NORTH_MIRROR_POS, 7.2);
    this.northMirror.pivot.rotation.y = puzzles.northMirrorYaw;
    this.root.add(this.northMirror.group);

    // 4. Multi-stage optical light relay beams
    const baseLensPt: Point = [BASE_MIRROR_POS[0], BASE_MIRROR_POS[1] + 1.18, BASE_MIRROR_POS[2]];
    const southLensPt: Point = [SOUTH_MIRROR_POS[0], SOUTH_MIRROR_POS[1] + 1.18, SOUTH_MIRROR_POS[2]];
    const northLensPt: Point = [NORTH_MIRROR_POS[0], NORTH_MIRROR_POS[1] + 1.18, NORTH_MIRROR_POS[2]];
    const bellCenterPt: Point = [cx, MAIN_BELL_PIVOT[1] + 0.6, cz];

    this.beamIntake = makeBeamSegment(EAST_WINDOW_LIGHT, baseLensPt, 0.14);
    this.beamBaseToShaft = makeBeamSegment(baseLensPt, SHAFT_BASE_POINT, 0.12);
    this.beamShaftToSouth = makeBeamSegment(SHAFT_BASE_POINT, southLensPt, 0.13);
    this.beamSouthToNorth = makeBeamSegment(southLensPt, northLensPt, 0.13);
    this.beamNorthToBell = makeBeamSegment(northLensPt, bellCenterPt, 0.13);
    this.beamBellToLantern = makeBeamSegment(bellCenterPt, LANTERN_CENTER, 0.16);
    this.root.add(
      this.beamIntake.mesh,
      this.beamBaseToShaft.mesh,
      this.beamShaftToSouth.mesh,
      this.beamSouthToNorth.mesh,
      this.beamNorthToBell.mesh,
      this.beamBellToLantern.mesh,
    );

    // 5. Colossal Main Fog Bell suspended in the open 8m gothic chamber (lathe-sculpted cathedral bell + warm belfry rim-light)
    this.mainBellPivot = new THREE.Group();
    this.mainBellPivot.position.set(MAIN_BELL_PIVOT[0], MAIN_BELL_PIVOT[1], MAIN_BELL_PIVOT[2]);
    const bronzeBellMat = getCh3Material('bronzeLit').clone();
    bronzeBellMat.color.setHex(0x88a898);
    bronzeBellMat.roughness = 0.34;
    bronzeBellMat.metalness = 0.62;
    bronzeBellMat.emissive.setHex(0x3a3222);
    bronzeBellMat.emissiveIntensity = 0.34;
    const bronzeRimMat = getCh3Material('amber').clone();
    bronzeRimMat.color.setHex(0xc8a468);
    bronzeRimMat.roughness = 0.28;
    bronzeRimMat.metalness = 0.72;
    bronzeRimMat.emissive.setHex(0x4a3418);
    bronzeRimMat.emissiveIntensity = 0.28;
    const bellProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.66, -0.18),
      new THREE.Vector2(0.94, -0.58),
      new THREE.Vector2(1.04, -1.35),
      new THREE.Vector2(1.28, -2.42),
      new THREE.Vector2(1.72, -3.42),
      new THREE.Vector2(2.14, -4.08),
      new THREE.Vector2(2.22, -4.32),
      new THREE.Vector2(2.04, -4.38),
    ];
    const bellBody = new THREE.Mesh(new THREE.LatheGeometry([...bellProfile].reverse(), 28), bronzeBellMat);
    const upperBand = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.085, 8, 28), bronzeRimMat);
    upperBand.rotation.x = Math.PI / 2;
    upperBand.position.y = -1.36;
    const midBand = new THREE.Mesh(new THREE.TorusGeometry(1.48, 0.08, 8, 28), bronzeRimMat);
    midBand.rotation.x = Math.PI / 2;
    midBand.position.y = -2.84;
    const lowerBand = new THREE.Mesh(new THREE.TorusGeometry(2.14, 0.11, 10, 28), bronzeRimMat);
    lowerBand.rotation.x = Math.PI / 2;
    lowerBand.position.y = -4.16;
    const bellCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, 0.65, 10), ironMat);
    bellCrown.position.y = 0.15;
    // Heavy timber headstock yoke + spoked ringing wheel
    const headstock = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.52, 0.64), rustMat);
    headstock.position.y = 0.52;
    const bellWheel = new THREE.Mesh(new THREE.TorusGeometry(1.36, 0.08, 8, 20), rustMat);
    bellWheel.position.set(1.74, 0.52, 0);
    bellWheel.rotation.y = Math.PI / 2;
    for (let s = 0; s < 4; s++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.64, 0.08), rustMat);
      spoke.rotation.x = (s * Math.PI) / 4;
      spoke.position.set(1.74, 0.52, 0);
      this.mainBellPivot.add(spoke);
    }
    const clapperShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 3.9, 8), ironMat);
    clapperShaft.position.y = -2.35;
    const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), bronzeRimMat);
    clapper.position.y = -4.42;
    this.mainBellPivot.add(bellBody, upperBand, midBand, lowerBand, bellCrown, headstock, bellWheel, clapperShaft, clapper);
    this.mainBellPivot.rotation.z = BELL_TILT_JAMMED;
    this.root.add(this.mainBellPivot);

    // Belfry sanctuary oil-lanterns & warm rim-light so the giant bronze bell reads clearly from S3 arrival & S2
    const belfryGlowMat = new THREE.MeshBasicMaterial({ color: 0xf4c878 });
    for (const sx of [-2.4, 2.4]) {
      const lampHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.42, 6), ironMat);
      lampHousing.position.set(cx + sx, MAIN_BELL_PIVOT[1] - 1.45, cz + 2.55);
      const lampCore = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), belfryGlowMat);
      lampCore.position.set(cx + sx, MAIN_BELL_PIVOT[1] - 1.48, cz + 2.55);
      this.root.add(lampHousing, lampCore);
    }
    const belfryLight = new THREE.PointLight(0xebb060, 22, 13, 1.35);
    belfryLight.position.set(cx, MAIN_BELL_PIVOT[1] - 2.3, cz + 2.8);
    this.root.add(belfryLight);

    // Main bell winch & pull cord at y = 27.0 south catwalk
    const winchGroup = new THREE.Group();
    winchGroup.position.set(BELL_WINCH_POS[0], BELL_WINCH_POS[1], BELL_WINCH_POS[2]);
    const postL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.35, 0.18), ironMat);
    postL.position.set(-0.42, 0.68, 0);
    const postR = postL.clone();
    postR.position.set(0.42, 0.68, 0);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.88, 12), rustMat);
    drum.rotation.z = Math.PI / 2;
    drum.position.y = 0.95;
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0xb7a078, roughness: 0.95 });
    this.winchCord = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.2, 6), ropeMat);
    this.winchCord.position.set(0, 1.6, -0.35);
    this.winchCord.rotation.x = 0.25;
    const winchLantern = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xffd796 }),
    );
    winchLantern.position.set(0.42, 1.48, 0);
    winchGroup.add(postL, postR, drum, this.winchCord, winchLantern);
    this.root.add(winchGroup);

    // Expanding cold-white acoustic shockwave ring from colossal bell
    this.shockRingMat = new THREE.MeshBasicMaterial({
      color: 0xd9f2ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shockRing = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.16, 10, 36), this.shockRingMat);
    this.shockRing.rotation.x = Math.PI / 2;
    this.shockRing.position.set(cx, MAIN_BELL_PIVOT[1] - 2.0, cz);
    this.root.add(this.shockRing);

    // Dense upper tower fog cap (parts when main bell rings)
    const mistMap = getSoftMistTexture();
    for (let i = 0; i < 6; i++) {
      const ang = (i * Math.PI) / 3;
      const mat = new THREE.MeshBasicMaterial({
        color: 0xc2d0d7,
        ...(mistMap ? { map: mistMap } : {}),
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(13.5, 6.2), mat);
      const baseY = 33.2 + (i % 2) * 1.4;
      mesh.position.set(cx + Math.cos(ang) * 4.8, baseY, cz + Math.sin(ang) * 4.8);
      mesh.lookAt(cx, baseY, cz);
      this.root.add(mesh);
      this.topFogPanels.push({ mesh, mat, baseY, phase: i * 1.1 });
    }

    // 6. Level 3 Lantern Room Fresnel Lens Core, Ignition Lever, Warm Beacon & Horizon Lights
    this.lensCoreMat = new THREE.MeshStandardMaterial({
      color: 0x8ea0aa,
      emissive: 0x3b5868,
      emissiveIntensity: 0.12,
      roughness: 0.28,
      metalness: 0.25,
    });
    const lensCore = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 0.96, 1.55, 16), this.lensCoreMat);
    lensCore.position.set(LANTERN_CENTER[0], LANTERN_CENTER[1], LANTERN_CENTER[2]);
    // Concentric brass Fresnel prism rings framing the amber core
    for (const ry of [-0.62, -0.22, 0.22, 0.62]) {
      const prismRing = new THREE.Mesh(new THREE.TorusGeometry(1.06, 0.045, 8, 24), bronzeRimMat);
      prismRing.rotation.x = Math.PI / 2;
      prismRing.position.set(LANTERN_CENTER[0], LANTERN_CENTER[1] + ry, LANTERN_CENTER[2]);
      this.root.add(prismRing);
    }
    this.root.add(lensCore);

    // Translucent sea-salt glass drum so the cool-white ready glow and warm amber Fresnel core shine through clearly
    const lanternGlassMat = new THREE.MeshStandardMaterial({
      color: 0xaad4e6,
      roughness: 0.18,
      metalness: 0.1,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const lanternGlass = new THREE.Mesh(new THREE.CylinderGeometry(2.55, 2.55, 3.0, 8, 1, true), lanternGlassMat);
    lanternGlass.position.set(LANTERN_CENTER[0], LANTERN_CENTER[1] + 0.1, LANTERN_CENTER[2]);
    this.root.add(lanternGlass);

    // Brass Fresnel rings around lens core
    const brassMat = new THREE.MeshStandardMaterial({ color: 0x9c7b48, roughness: 0.38, metalness: 0.68 });
    for (const dy of [-0.55, 0, 0.55]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.045, 8, 20), brassMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(LANTERN_CENTER[0], LANTERN_CENTER[1] + dy, LANTERN_CENTER[2]);
      this.root.add(ring);
    }

    // Ignition Lever Console at IGNITION_LEVER_POS
    const leverStand = new THREE.Group();
    leverStand.position.set(IGNITION_LEVER_POS[0], IGNITION_LEVER_POS[1], IGNITION_LEVER_POS[2]);
    const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.1, 0.56), ironMat);
    consoleBox.position.y = 0.55;
    leverStand.add(consoleBox);

    this.leverArm = new THREE.Group();
    this.leverArm.position.set(0, 1.05, 0);
    const armRod = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.72, 8), brassMat);
    armRod.position.y = 0.36;
    const armKnob = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), brassMat);
    armKnob.position.y = 0.74;
    this.leverArm.add(armRod, armKnob);
    this.leverArm.rotation.z = -0.45;
    leverStand.add(this.leverArm);

    this.leverLampMat = new THREE.MeshBasicMaterial({ color: 0x455660 });
    const leverLamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), this.leverLampMat);
    leverLamp.position.set(0.24, 1.12, 0);
    leverStand.add(leverLamp);
    this.root.add(leverStand);

    // Warm Lantern PointLight (ramps up on ignition)
    this.lanternLight = new THREE.PointLight(0xffb85c, 0, 46, 1.4);
    this.lanternLight.position.set(LANTERN_CENTER[0], LANTERN_CENTER[1], LANTERN_CENTER[2]);
    this.root.add(this.lanternLight);

    // Sweeping dual warm lighthouse beam cones
    this.beaconGroup = new THREE.Group();
    this.beaconGroup.position.set(LANTERN_CENTER[0], LANTERN_CENTER[1], LANTERN_CENTER[2]);
    this.beaconMat = new THREE.MeshBasicMaterial({
      color: 0xffd284,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (const dir of [-1, 1]) {
      const coneGeo = new THREE.ConeGeometry(7.2, 68, 16, 1, true);
      coneGeo.translate(0, -34, 0);
      coneGeo.rotateZ((dir * Math.PI) / 2);
      const cone = new THREE.Mesh(coneGeo, this.beaconMat);
      this.beaconGroup.add(cone);
    }
    this.root.add(this.beaconGroup);

    // Subtle distant horizon lights (Ch1 + Ch2 warm dots south, faint cold winter tower north) after lighting
    this.distantLightsMat = new THREE.MeshBasicMaterial({
      color: 0xffcf7e,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ch1Dot = new THREE.Mesh(new THREE.SphereGeometry(1.1, 10, 8), this.distantLightsMat);
    ch1Dot.position.set(-46, 20, 74);
    const ch2Dot = new THREE.Mesh(new THREE.SphereGeometry(1.0, 10, 8), this.distantLightsMat);
    ch2Dot.position.set(36, 24, 58);
    this.root.add(ch1Dot, ch2Dot);

    this.northSilhouetteMat = new THREE.MeshBasicMaterial({
      color: 0xd9eef8,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const northTower = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.6, 26, 8), this.northSilhouetteMat);
    northTower.position.set(8, 22, -245);
    this.root.add(northTower);

    this.sync(puzzles, 0, null);
  }

  sync(
    puzzles: BellTowerPuzzles,
    dt: number,
    activeMechanism: 'baseMirror' | 'southMirror' | 'northMirror' | null,
  ): void {
    this.time += dt;
    this.seaWater.update(dt);

    // 1. Level 1 Tidal Counterweight Well
    const bob = Math.sin(this.time * 1.8) * 0.03;
    this.wellWater.position.y = puzzles.wellWaterLevel + bob;
    const floatRatio = puzzles.counterweightFloatRatio;
    this.floatBox.position.y = puzzles.wellWaterLevel + 0.12 + floatRatio * 0.14 + bob * floatRatio;
    this.floatBox.rotation.z = (1 - floatRatio) * 0.08;
    for (const chain of this.chainMeshes) {
      chain.position.y = this.floatBox.position.y + 7.5;
    }

    if (puzzles.wellTransitioning) {
      this.wheelAngle += dt * (puzzles.wellFlooded ? 3.2 : -3.2);
    }
    this.sluiceWheel.rotation.z = this.wheelAngle;
    const lamp0 = this.sluiceLamps[0]?.material as THREE.MeshBasicMaterial | undefined;
    const lamp1 = this.sluiceLamps[1]?.material as THREE.MeshBasicMaterial | undefined;
    if (lamp0) lamp0.color.setHex(puzzles.wellFlooded ? 0x3b484f : 0x6ea8c4);
    if (lamp1) lamp1.color.setHex(puzzles.counterweightFree ? 0xd9f2ff : 0x3b484f);

    // 2. Smooth rotatable guide mirrors
    const lerpAngle = (cur: number, tgt: number): number => {
      let d = tgt - cur;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      return cur + d * Math.min(1, dt * 8);
    };
    const updateMirror = (
      rig: MirrorRig,
      targetYaw: number,
      aligned: boolean,
      active: boolean,
      lit: boolean,
    ): void => {
      rig.pivot.rotation.y = dt === 0 ? targetYaw : lerpAngle(rig.pivot.rotation.y, targetYaw);
      rig.guideMat.opacity = active ? 0.46 : aligned ? 0.26 : 0.1;
      rig.guideMat.color.setHex(aligned ? 0xe5f8ff : 0xa5c3cf);
      rig.plateMat.emissiveIntensity = lit ? 0.85 : aligned ? 0.45 : 0.18;
    };

    updateMirror(this.baseMirror, puzzles.baseMirrorYaw, puzzles.baseMirrorAligned, activeMechanism === 'baseMirror', true);
    updateMirror(this.southMirror, puzzles.southMirrorYaw, puzzles.southMirrorAligned, activeMechanism === 'southMirror', puzzles.baseBeamActive);
    updateMirror(this.northMirror, puzzles.northMirrorYaw, puzzles.northMirrorAligned, activeMechanism === 'northMirror', puzzles.southBeamActive);

    // 3. Stage-by-stage optical relay beams
    const pulse = 0.92 + Math.sin(this.time * 3.2) * 0.08;
    this.beamIntake.mat.opacity = 0.34 * pulse;
    this.beamBaseToShaft.mat.opacity = puzzles.baseBeamActive ? 0.44 * pulse : 0;
    this.beamShaftToSouth.mat.opacity = puzzles.baseBeamActive ? 0.42 * pulse : 0;
    this.beamSouthToNorth.mat.opacity = puzzles.southBeamActive ? 0.46 * pulse : 0;
    this.beamNorthToBell.mat.opacity = puzzles.northBeamActive ? 0.46 * pulse : 0;
    this.beamBellToLantern.mat.opacity = puzzles.ignitionReady ? 0.56 * pulse : 0;

    // 4. Colossal Main Fog Bell swing + plumb + shockwave + upper fog dissipation
    const baseTilt = BELL_TILT_JAMMED * (1 - puzzles.bellPlumbProgress);
    const tollP = puzzles.bellTollProgress;
    const swingAmp = tollP > 0 && tollP < 1 ? Math.sin(tollP * Math.PI * 6) * (1 - tollP) * 0.24 : 0;
    const lampEcho = puzzles.lampLit && puzzles.lampProgress < 1
      ? Math.sin(puzzles.lampProgress * Math.PI * 4) * (1 - puzzles.lampProgress) * 0.05
      : 0;
    this.mainBellPivot.rotation.z = baseTilt + swingAmp + lampEcho;
    this.winchCord.position.y = 1.6 - (puzzles.bellTolling ? Math.sin(tollP * Math.PI) * 0.28 : 0);

    if (tollP > 0 && tollP < 1) {
      this.shockRing.visible = true;
      const s = 1 + tollP * 9.5;
      this.shockRing.scale.set(s, s, 1);
      this.shockRingMat.opacity = (1 - tollP) * 0.62;
    } else {
      this.shockRing.visible = false;
      this.shockRingMat.opacity = 0;
    }

    const fogRemain = 1 - puzzles.topFogClearProgress;
    for (const panel of this.topFogPanels) {
      panel.mesh.visible = fogRemain > 0.02;
      panel.mat.opacity = fogRemain * 0.44;
      panel.mesh.position.y = panel.baseY + Math.sin(this.time * 0.7 + panel.phase) * 0.25 + (1 - fogRemain) * 2.4;
    }

    // 5. Level 3 Lantern Room Fresnel Core, Lever & Warm Beacon
    const lp = puzzles.lampProgress;
    if (puzzles.lampLit) {
      this.lensCoreMat.color.setHex(0xffe1a6);
      this.lensCoreMat.emissive.setHex(0xffa838);
      this.lensCoreMat.emissiveIntensity = 0.7 + lp * 2.2;
      this.leverArm.rotation.z = -0.45 + Math.min(1, lp * 2.4) * 0.9;
      this.leverLampMat.color.setHex(0xffc970);
      this.lanternLight.intensity = lp * 5.2;
      this.beaconMat.opacity = lp * 0.24;
      this.beaconGroup.rotation.y += dt * 0.35;
      this.distantLightsMat.opacity = lp * 0.85;
      this.northSilhouetteMat.opacity = lp * 0.28;
    } else if (puzzles.ignitionReady) {
      const readyPulse = 0.65 + Math.sin(this.time * 4.0) * 0.25;
      this.lensCoreMat.color.setHex(0xd4edf8);
      this.lensCoreMat.emissive.setHex(0x8fd2ef);
      this.lensCoreMat.emissiveIntensity = readyPulse;
      this.leverArm.rotation.z = -0.45;
      this.leverLampMat.color.setHex(0xcff2ff);
      this.lanternLight.intensity = 0;
      this.beaconMat.opacity = 0;
      this.distantLightsMat.opacity = 0;
      this.northSilhouetteMat.opacity = 0;
    } else {
      this.lensCoreMat.color.setHex(0x8ea0aa);
      this.lensCoreMat.emissive.setHex(0x3b5868);
      this.lensCoreMat.emissiveIntensity = 0.12;
      this.leverArm.rotation.z = -0.45;
      this.leverLampMat.color.setHex(0x455660);
      this.lanternLight.intensity = 0;
      this.beaconMat.opacity = 0;
      this.distantLightsMat.opacity = 0;
      this.northSilhouetteMat.opacity = 0;
    }
  }

  dispose(): void {
    disposeObject3D(this.root);
  }
}
