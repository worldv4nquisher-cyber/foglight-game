import * as THREE from 'three';
import type { AssetLoader } from '@/assets/AssetLoader';
import { manifest, type AssetEntry } from '@/assets/manifest';
import { SKY_CLOUDS_KEY } from '@/world/SkyDome';
import { Water, WATER_NORMAL_KEY, RAIN_RIPPLE_KEY } from '@/world/Water';
import { getCh3Material } from './ch3Materials';
import {
  BARGE_SLOT_Z,
  CLUE_POS,
  GATE_POS,
  PORTAL_LENS,
  SLUICE_CONTROL,
  type NavePuzzles,
} from './nave';

const PROP_KEYS = [
  'prop-boat-rowboat',
  'prop-crate-a',
  'prop-barrel-a',
  'prop-rope-coil-a',
  'prop-net-pile-a',
  'prop-buoy-a',
  'prop-lantern-brass',
] as const;

const AUDIO_KEYS = [
  'amb-waves-near',
  'amb-water-in-tower',
  'sfx-raft-push-loop',
  'amb-wind-soft',
  'sfx-tide-fall',
  'sfx-tide-rise',
  'sfx-raft-float',
  'sfx-raft-lock',
  'sfx-mirror-click',
  'sfx-beam-connect',
  'sfx-gate-open',
] as const;

export const NAVE_ART_ENTRIES: AssetEntry[] = manifest.filter((e) =>
  e.key === WATER_NORMAL_KEY
  || e.key === RAIN_RIPPLE_KEY
  || e.key === SKY_CLOUDS_KEY
  || e.key === 'lut-overcast-after-rain'
  || e.key.startsWith('char-xi')
  || e.key.startsWith('tex-xi')
  || (PROP_KEYS as readonly string[]).includes(e.key)
  || (AUDIO_KEYS as readonly string[]).includes(e.key),
);

function cloneProp(assets: AssetLoader, key: string): THREE.Object3D | null {
  if (!assets.has(key)) return null;
  const obj = assets.getModel(key).clone(true);
  obj.traverse((n) => {
    if (n instanceof THREE.Mesh) {
      n.castShadow = true;
      n.receiveShadow = true;
    }
  });
  return obj;
}

function makePlaqueTexture(char: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#5c4b39';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#3b2f24';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 116, 116);
  ctx.fillStyle = '#e7ddc8';
  ctx.font = 'bold 74px serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(char, 64, 68);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class NaveArt {
  readonly root = new THREE.Group();
  readonly water: Water;
  private readonly boat = new THREE.Group();
  private readonly barge = new THREE.Group();
  private readonly mirrorHead = new THREE.Group();
  private readonly aimGuide: THREE.Mesh;
  private readonly sluiceWheel = new THREE.Group();
  private readonly tierLamps: THREE.MeshStandardMaterial[] = [];
  private readonly skylightShaft: THREE.Mesh;
  private readonly reflectedBeam: THREE.Mesh;
  private readonly lensMat: THREE.MeshStandardMaterial;
  private readonly lensLight: THREE.PointLight;
  private readonly waveGate = new THREE.Group();
  private readonly pierRailBar: THREE.Mesh;
  private wheelAngle = 0;
  private mirrorVisualAngle = 0;
  private elapsed = 0;

  constructor(assets: AssetLoader, puzzles: NavePuzzles) {
    // 1. Animated calm lagoon water rising/falling with tide
    this.water = new Water(760, 48, 0x2b4a56, 0.14);
    this.water.position.set(0, puzzles.waterLevel, -45);
    this.water.setDetail(
      assets.has(WATER_NORMAL_KEY) ? assets.getTexture(WATER_NORMAL_KEY) : null,
      assets.has(RAIN_RIPPLE_KEY) ? assets.getTexture(RAIN_RIPPLE_KEY) : null,
    );
    this.root.add(this.water);

    // 2. Xi's moored rowboat at south-east sea arch
    this.boat.position.set(5.2, puzzles.waterLevel, 9.8);
    this.boat.rotation.y = -0.18;
    const rowboat = cloneProp(assets, 'prop-boat-rowboat');
    if (rowboat) {
      rowboat.scale.setScalar(0.95);
      this.boat.add(rowboat);
    } else {
      const hull = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 0.42, 3.8),
        new THREE.MeshStandardMaterial({ color: 0x6f5f50, roughness: 0.85 }),
      );
      hull.position.y = 0.2;
      this.boat.add(hull);
    }
    this.root.add(this.boat);

    // 3. Three-level tide sluice wheel + 3 tier indicator lamps on East Cloister
    const wheelHub = new THREE.Group();
    wheelHub.position.set(SLUICE_CONTROL[0], 3.45, SLUICE_CONTROL[2]);
    const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x7d9284, roughness: 0.45, metalness: 0.65 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.075, 10, 20), bronzeMat);
    this.sluiceWheel.add(ring);
    for (let i = 0; i < 6; i++) {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.12, 8), bronzeMat);
      spoke.rotation.z = (i * Math.PI) / 3;
      this.sluiceWheel.add(spoke);
    }
    wheelHub.add(this.sluiceWheel);
    this.root.add(wheelHub);

    // Three indicator lamps (Low / Mid / High) along west side of sluice pedestal
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x45535a,
        emissive: 0x000000,
        roughness: 0.35,
      });
      this.tierLamps.push(mat);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), mat);
      lamp.position.set(SLUICE_CONTROL[0] - 0.56, 2.55 + i * 0.28, SLUICE_CONTROL[2]);
      this.root.add(lamp);
    }

    // 4. Flat-bottom repair barge carrying rotatable copper mirror
    const timberMat = getCh3Material('timber').clone();
    const plankMat = getCh3Material('walk').clone();
    const beamMat = getCh3Material('beam').clone();
    const ironMat = getCh3Material('iron').clone();
    const hullMesh = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.62, 4.7), timberMat);
    hullMesh.position.y = -0.32;
    hullMesh.castShadow = true;
    hullMesh.receiveShadow = true;
    this.barge.add(hullMesh);
    // Tapered bow & stern prow knees + side gunwale rails + iron hull strake
    for (const sz of [-1, 1]) {
      const prow = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.56, 0.72), beamMat);
      prow.position.set(0, -0.26, sz * 2.55);
      prow.rotation.x = sz * 0.24;
      this.barge.add(prow);
    }
    for (const sx of [-1.56, 1.56]) {
      const gunwale = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 4.85), beamMat);
      gunwale.position.set(sx, 0.09, 0);
      const strake = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 4.78), ironMat);
      strake.position.set(sx + Math.sign(sx) * 0.05, -0.22, 0);
      this.barge.add(gunwale, strake);
    }
    const deckMesh = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.14, 4.5), plankMat);
    deckMesh.position.y = -0.02;
    deckMesh.receiveShadow = true;
    this.barge.add(deckMesh);

    // Iron corner bumpers & mooring cleats
    for (const sx of [-1.52, 1.52]) {
      for (const sz of [-2.22, 2.22]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.45, 0.18), ironMat);
        post.position.set(sx, 0.12, sz);
        const cleat = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.36), ironMat);
        cleat.position.set(sx, 0.38, sz);
        this.barge.add(post, cleat);
      }
    }

    // Warm brass wind-lantern on barge south-east corner so it reads clearly in fog
    const bargeLantern = cloneProp(assets, 'prop-lantern-brass');
    if (bargeLantern) {
      bargeLantern.position.set(1.25, 0.38, 1.95);
      bargeLantern.scale.setScalar(0.95);
      this.barge.add(bargeLantern);
    }
    const bargeGlow = new THREE.PointLight(0xffcb80, 1.6, 8, 1.6);
    bargeGlow.position.set(1.25, 0.72, 1.95);
    this.barge.add(bargeGlow);

    // Copper mirror pedestal, compass-rose collar & gimbal yoke
    const basePedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.58, 0.82, 12), ironMat);
    basePedestal.position.y = 0.41;
    const dialRing = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.05, 8, 20), bronzeMat);
    dialRing.rotation.x = Math.PI / 2;
    dialRing.position.y = 0.82;
    this.barge.add(basePedestal, dialRing);

    this.mirrorHead.position.y = 1.25;
    for (const sy of [-0.9, 0.9]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.68, 0.12), bronzeMat);
      arm.position.set(sy, -0.18, 0);
      this.mirrorHead.add(arm);
    }
    const yokeBase = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.12, 0.14), bronzeMat);
    yokeBase.position.set(0, -0.5, 0);
    this.mirrorHead.add(yokeBase);
    const frame = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.86, 0.14, 18), bronzeMat);
    frame.rotation.x = Math.PI / 2 - 0.36;
    this.mirrorHead.add(frame);
    const face = new THREE.Mesh(
      new THREE.CylinderGeometry(0.76, 0.76, 0.06, 18),
      new THREE.MeshStandardMaterial({
        color: 0xdce9ef,
        emissive: 0x3b5866,
        emissiveIntensity: 0.4,
        roughness: 0.15,
        metalness: 0.85,
      }),
    );
    face.rotation.x = Math.PI / 2 - 0.36;
    face.position.set(0, 0.04, -0.06);
    this.mirrorHead.add(face);

    // Directional brass pointer fin on mirror back so aim direction is obvious
    const pointer = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.45, 6), bronzeMat);
    pointer.rotation.x = -Math.PI / 2;
    pointer.position.set(0, 0.92, -0.45);
    this.mirrorHead.add(pointer);

    // Subtle aim sightline ray extending forward (-Z) from mirror directly toward PORTAL_LENS while aiming at Mid Tide
    const guideDy = PORTAL_LENS[1] - 3.6;
    const guideDz = Math.abs(PORTAL_LENS[2] - (BARGE_SLOT_Z - 0.15));
    const guideLen = Math.hypot(guideDy, guideDz);
    const guideGeo = new THREE.CylinderGeometry(0.05, 0.16, guideLen, 8, 1, true);
    guideGeo.rotateX(Math.PI / 2);
    guideGeo.translate(0, 0, -guideLen / 2);
    this.aimGuide = new THREE.Mesh(
      guideGeo,
      new THREE.MeshBasicMaterial({
        color: 0xcbe8f2,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      }),
    );
    this.aimGuide.position.set(0, 0.35, -0.15);
    this.aimGuide.rotation.x = Math.atan2(guideDy, guideDz);
    this.mirrorHead.add(this.aimGuide);

    this.barge.add(this.mirrorHead);
    this.root.add(this.barge);

    // 5. Cold-white skylight shaft streaming down at z = -12.0
    this.skylightShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(1.05, 2.05, 17.6, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xdceef5,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.skylightShaft.position.set(0, 9.2, BARGE_SLOT_Z);
    this.root.add(this.skylightShaft);

    // 6. Reflected light beam from High-Tide mirror [0, 4.15, -12.0] to Portal Lens [0, 9.4, -25.2]
    const beamStart = new THREE.Vector3(0, 4.15, BARGE_SLOT_Z);
    const beamEnd = new THREE.Vector3(PORTAL_LENS[0], PORTAL_LENS[1], PORTAL_LENS[2]);
    const beamLen = beamStart.distanceTo(beamEnd);
    const beamGeo = new THREE.CylinderGeometry(0.18, 0.38, beamLen, 12, 1, true);
    beamGeo.translate(0, beamLen / 2, 0);
    beamGeo.rotateX(Math.PI / 2);
    this.reflectedBeam = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({
        color: 0xfff0cc,
        transparent: true,
        opacity: 0.68,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.reflectedBeam.position.copy(beamStart);
    this.reflectedBeam.lookAt(beamEnd);
    this.reflectedBeam.visible = false;
    this.root.add(this.reflectedBeam);

    // 7. North High-Arch Portal Lens (charges warm amber-white when beam hits)
    this.lensMat = new THREE.MeshStandardMaterial({
      color: 0x5c737c,
      emissive: 0x1a262c,
      emissiveIntensity: 0.3,
      roughness: 0.2,
      metalness: 0.4,
    });
    const lensRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.14, 10, 20), bronzeMat);
    lensRing.position.set(PORTAL_LENS[0], PORTAL_LENS[1], PORTAL_LENS[2]);
    this.root.add(lensRing);
    const lensGlass = new THREE.Mesh(new THREE.SphereGeometry(0.82, 16, 12), this.lensMat);
    lensGlass.scale.set(1, 1, 0.35);
    lensGlass.position.set(PORTAL_LENS[0], PORTAL_LENS[1], PORTAL_LENS[2]);
    this.root.add(lensGlass);
    this.lensLight = new THREE.PointLight(0xffdca0, 0, 18, 1.5);
    this.lensLight.position.set(PORTAL_LENS[0], PORTAL_LENS[1], PORTAL_LENS[2] + 0.8);
    this.root.add(this.lensLight);

    // 8. North Wave-Lock Stone Gate (rises smoothly when gateOpen)
    const gateSlab = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 4.8, 0.65),
      getCh3Material('stoneDark').clone(),
    );
    gateSlab.castShadow = true;
    gateSlab.receiveShadow = true;
    this.waveGate.add(gateSlab);
    for (const bx of [-1.2, 0, 1.2]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 4.4, 0.78), ironMat);
      bar.position.x = bx;
      this.waveGate.add(bar);
    }
    for (const by of [-1.5, 0, 1.5]) {
      const cross = new THREE.Mesh(new THREE.BoxGeometry(4.1, 0.2, 0.8), ironMat);
      cross.position.y = by;
      this.waveGate.add(cross);
    }
    for (const rx of [-1.6, 1.6]) {
      const eye = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.05, 6, 12), ironMat);
      eye.position.set(rx, 2.52, 0);
      this.waveGate.add(eye);
    }
    this.waveGate.position.set(GATE_POS[0], 4.4, GATE_POS[2]);
    this.root.add(this.waveGate);

    // 9. Removable safety chain bar at tip of East Boarding Pier (drops when barge is boardable at Mid Tide)
    this.pierRailBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.14, 2.3),
      new THREE.MeshStandardMaterial({ color: 0x8f7e65, roughness: 0.75 }),
    );
    this.pierRailBar.position.set(1.75, 2.88, BARGE_SLOT_Z);
    this.root.add(this.pierRailBar);

    // 10. Father's Clues on West Aisle: bollard + snapped rope + cracked 「苇」 crate
    this.buildFatherClues(assets);

    // 11. East Cloister props & subtle warm accent lights
    this.dressCloister(assets);

    this.mirrorVisualAngle = puzzles.mirrorAngleRad;
    this.sync(puzzles, 0);
  }

  private buildFatherClues(assets: AssetLoader): void {
    const g = new THREE.Group();
    g.position.set(CLUE_POS[0], CLUE_POS[1], CLUE_POS[2]);

    const bollard = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.28, 0.85, 10),
      new THREE.MeshStandardMaterial({ color: 0x525d64, roughness: 0.9 }),
    );
    bollard.position.set(0.35, 0.42, 0.4);
    g.add(bollard);

    const rope = cloneProp(assets, 'prop-rope-coil-a');
    if (rope) {
      rope.position.set(0.35, 0.05, 0.4);
      rope.scale.setScalar(1.1);
      g.add(rope);
    }

    // Snapped hemp rope tail trailing across the wet stone floor
    const tail = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.035, 1.45, 6),
      new THREE.MeshStandardMaterial({ color: 0x9c8b6e, roughness: 0.95 }),
    );
    tail.rotation.z = Math.PI / 2;
    tail.rotation.y = 0.42;
    tail.position.set(1.0, 0.05, 0.75);
    g.add(tail);

    // Smashed「苇」wooden prism crate
    const crate = cloneProp(assets, 'prop-crate-a');
    if (crate) {
      crate.position.set(-0.35, 0.0, -0.45);
      crate.rotation.set(0.18, 0.45, -0.22);
      crate.scale.setScalar(0.85);
      g.add(crate);
    } else {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.85, 0.55, 0.7),
        new THREE.MeshStandardMaterial({ color: 0x6b5640, roughness: 0.9 }),
      );
      box.position.set(-0.35, 0.25, -0.45);
      box.rotation.set(0.18, 0.45, -0.22);
      g.add(box);
    }

    // Carved 「苇」 lid plaque resting against the broken crate
    const plaqueTex = makePlaqueTexture('苇');
    const plaque = new THREE.Mesh(
      new THREE.BoxGeometry(0.56, 0.56, 0.06),
      new THREE.MeshStandardMaterial({ map: plaqueTex, roughness: 0.8 }),
    );
    plaque.position.set(-0.05, 0.28, -0.05);
    plaque.rotation.set(-0.35, 0.65, 0.12);
    g.add(plaque);

    this.root.add(g);
  }

  private dressCloister(assets: AssetLoader): void {
    const place = (key: string, pos: [number, number, number], ry = 0, scale = 1): void => {
      const obj = cloneProp(assets, key);
      if (!obj) return;
      obj.position.set(pos[0], pos[1], pos[2]);
      obj.rotation.y = ry;
      obj.scale.setScalar(scale);
      this.root.add(obj);
    };

    // East Cloister repair supplies & mooring gear
    place('prop-barrel-a', [11.3, 2.0, 7.6], 0.3, 0.95);
    place('prop-crate-a', [11.2, 2.0, 6.2], -0.2, 0.85);
    place('prop-rope-coil-a', [8.1, 2.0, 8.6], 0.5, 1.0);
    place('prop-net-pile-a', [11.2, 2.0, -5.5], 0.8, 1.05);
    place('prop-buoy-a', [11.1, 2.0, -9.2], 0.4, 0.9);
    place('prop-barrel-a', [11.3, 2.0, -16.8], 1.1, 0.95);
    place('prop-crate-a', [11.2, 2.0, -18.2], 0.15, 0.8);

    // Subtle warm brass wind-lanterns at Sluice Wheel & Boarding Pier entrance
    place('prop-lantern-brass', [8.4, 3.25, 3.6], 0, 1.0);
    place('prop-lantern-brass', [7.6, 3.0, -10.8], 0, 1.0);
    const sluiceLight = new THREE.PointLight(0xffcf88, 2.2, 11, 1.5);
    sluiceLight.position.set(8.4, 3.6, 3.6);
    this.root.add(sluiceLight);
    const pierLight = new THREE.PointLight(0xffcf88, 1.8, 10, 1.5);
    pierLight.position.set(7.4, 3.3, -10.8);
    this.root.add(pierLight);
  }

  sync(puzzles: NavePuzzles, dt: number): void {
    this.elapsed += dt;
    this.water.update(dt);
    this.water.position.y = puzzles.waterLevel;

    // Gentle boat bobbing on lagoon water
    const bob = Math.sin(this.elapsed * 1.4) * 0.04;
    this.boat.position.y = puzzles.waterLevel + bob;
    this.boat.rotation.z = Math.sin(this.elapsed * 1.1) * 0.025;

    // Sluice wheel rotation & 3 tier lamps
    const targetWheel = puzzles.tide === 'low' ? -1.4 : puzzles.tide === 'mid' ? 0 : 1.4;
    this.wheelAngle += (targetWheel - this.wheelAngle) * Math.min(1, dt * 6);
    this.sluiceWheel.rotation.z = this.wheelAngle;

    const activeIdx = puzzles.tide === 'low' ? 0 : puzzles.tide === 'mid' ? 1 : 2;
    this.tierLamps.forEach((mat, idx) => {
      const lit = idx === activeIdx;
      mat.color.setHex(lit ? 0xffe2a8 : 0x45535a);
      mat.emissive.setHex(lit ? 0xd89d4a : 0x000000);
      mat.emissiveIntensity = lit ? 1.4 : 0;
    });

    // Repair barge position & gentle floating bob when water lifts it off the rail
    const floating = puzzles.waterLevel + 0.95 > 1.02;
    const bargeBob = floating ? Math.sin(this.elapsed * 1.6 + 0.7) * 0.022 : 0;
    this.barge.position.set(0, puzzles.bargeDeckY + bargeBob, puzzles.bargeZ);

    // Smooth copper mirror yaw rotation
    const targetYaw = puzzles.mirrorAngleRad;
    let diff = targetYaw - this.mirrorVisualAngle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.mirrorVisualAngle += diff * Math.min(1, dt * 10);
    this.mirrorHead.rotation.y = this.mirrorVisualAngle;

    // Show aim sightline guide when player can board/aim the barge at Mid Tide
    this.aimGuide.visible = puzzles.canBoardBarge;
    (this.aimGuide.material as THREE.MeshBasicMaterial).color.setHex(
      puzzles.mirrorAligned ? 0xffe6a8 : 0xcbe8f2,
    );

    // Reflected beam + Portal Lens charge glow
    this.reflectedBeam.visible = puzzles.beamActive;
    const c = puzzles.lockCharge;
    this.lensMat.color.setRGB(
      THREE.MathUtils.lerp(0.36, 1.0, c),
      THREE.MathUtils.lerp(0.45, 0.92, c),
      THREE.MathUtils.lerp(0.49, 0.72, c),
    );
    this.lensMat.emissive.setRGB(
      THREE.MathUtils.lerp(0.1, 1.0, c),
      THREE.MathUtils.lerp(0.15, 0.82, c),
      THREE.MathUtils.lerp(0.17, 0.45, c),
    );
    this.lensMat.emissiveIntensity = 0.3 + c * 2.2;
    this.lensLight.intensity = c * 6.5;

    // Wave-Lock Stone Gate smoothly lifts +4.6m into the arch lintel
    this.waveGate.position.y = 4.4 + puzzles.gateProgress * 4.6;

    // Pier stop bar visible whenever barge is NOT boardable
    this.pierRailBar.visible = !puzzles.canBoardBarge;
  }

  dispose(): void {
    this.water.geometry.dispose();
    (this.water.material as THREE.Material).dispose();
  }
}
