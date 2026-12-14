import * as THREE from 'three';
import type { AssetLoader } from '@/assets/AssetLoader';
import { manifest, type AssetEntry } from '@/assets/manifest';
import { SKY_CLOUDS_KEY } from '@/world/SkyDome';
import { Water, WATER_NORMAL_KEY, RAIN_RIPPLE_KEY } from '@/world/Water';
import { getCh3Material, getSoftMistTexture } from './ch3Materials';
import {
  ALCOVE_SLUICE_POS,
  BASS_BELL_POS,
  CHASM_TARGET,
  CHIME_CORD_POS,
  EAST_BELL_POS,
  STELE_CHART_POS,
  WATCH_LOG_POS,
  WEST_BELL_POS,
  aimYaw,
  type TerracePuzzles,
} from './terrace';

const PROP_KEYS = [
  'prop-crate-a',
  'prop-barrel-a',
  'prop-rope-coil-a',
  'prop-lantern-brass',
] as const;

const AUDIO_KEYS = [
  'amb-waves-near',
  'amb-water-in-tower',
  'sfx-dial-click',
  'amb-wind-soft',
  'amb-foghorn-far-a',
  'sfx-tide-fall',
  'sfx-tide-rise',
  'sfx-tide-bell-ring',
  'sfx-tide-bell-clapper',
  'sfx-mirror-click',
  'sfx-beam-connect',
  'sfx-gate-open',
] as const;

export const TERRACE_ART_ENTRIES: AssetEntry[] = manifest.filter((e) =>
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
  obj.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = false;
      o.receiveShadow = false;
    }
  });
  return obj;
}

function makeChartTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 320;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#38434a';
  ctx.fillRect(0, 0, 256, 320);
  ctx.strokeStyle = '#9db4bc';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, 236, 300);

  // Carved sea-lane bell diagram: 3 bell circles converging on central pavilion bridge
  ctx.strokeStyle = '#c8dce2';
  ctx.lineWidth = 3;
  // Pavilion target at top center
  ctx.beginPath();
  ctx.arc(128, 88, 22, 0, Math.PI * 2);
  ctx.stroke();
  // East, West, Bass bells
  const bells: ReadonlyArray<readonly [number, number]> = [[200, 185], [56, 175], [185, 250]];
  for (const [bx, by] of bells) {
    ctx.beginPath();
    ctx.arc(bx, by, 14, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(128, 88);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.fillStyle = '#d7e6ea';
  ctx.font = 'bold 24px serif';
  ctx.textAlign = 'center';
  ctx.fillText('三钟航道谱', 128, 42);
  ctx.font = '18px serif';
  ctx.fillText('退潮 · 定向 · 合鸣', 128, 294);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeLogbookTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#cfc5b0';
  ctx.fillRect(0, 0, 256, 192);
  ctx.fillStyle = '#8b7b65';
  ctx.fillRect(126, 0, 4, 192);
  ctx.strokeStyle = '#53493d';
  ctx.lineWidth = 2;
  for (let y = 26; y < 170; y += 18) {
    ctx.beginPath();
    ctx.moveTo(16, y);
    ctx.lineTo(114, y);
    ctx.moveTo(142, y);
    ctx.lineTo(240, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildBronzeBell(scale: number): THREE.Group {
  const g = new THREE.Group();
  const bronze = getCh3Material('bronze').clone();
  const bronzeLit = getCh3Material('bronzeLit').clone();
  const iron = getCh3Material('iron').clone();
  const timber = getCh3Material('beam').clone();

  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.24 * scale, -0.06 * scale),
    new THREE.Vector2(0.36 * scale, -0.24 * scale),
    new THREE.Vector2(0.41 * scale, -0.62 * scale),
    new THREE.Vector2(0.54 * scale, -1.04 * scale),
    new THREE.Vector2(0.79 * scale, -1.36 * scale),
    new THREE.Vector2(0.83 * scale, -1.44 * scale),
    new THREE.Vector2(0.74 * scale, -1.46 * scale),
  ];
  const body = new THREE.Mesh(new THREE.LatheGeometry([...profile].reverse(), 20), bronze);
  const rimBand = new THREE.Mesh(new THREE.TorusGeometry(0.72 * scale, 0.045 * scale, 8, 20), bronzeLit);
  rimBand.rotation.x = Math.PI / 2;
  rimBand.position.y = -1.24 * scale;
  const shoulderBand = new THREE.Mesh(new THREE.TorusGeometry(0.4 * scale, 0.03 * scale, 6, 18), bronzeLit);
  shoulderBand.rotation.x = Math.PI / 2;
  shoulderBand.position.y = -0.52 * scale;
  const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.15 * scale, 8, 6), iron);
  clapper.position.y = -1.42 * scale;
  const yoke = new THREE.Mesh(new THREE.BoxGeometry(1.05 * scale, 0.24 * scale, 0.38 * scale), timber);
  yoke.position.y = 0.08 * scale;
  for (const sx of [-0.34, 0.34]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.08 * scale, 0.28 * scale, 0.42 * scale), iron);
    strap.position.set(sx * scale, 0.08 * scale, 0);
    g.add(strap);
  }

  g.add(body, rimBand, shoulderBand, clapper, yoke);
  return g;
}

interface RotatingHoodRig {
  readonly pivot: THREE.Group;
  readonly guide: THREE.Mesh;
  readonly guideMat: THREE.MeshBasicMaterial;
  readonly bell: THREE.Group;
}

function buildRotatingHoodRig(
  pos: readonly [number, number, number],
  bellYOffset: number,
  bellScale: number,
  hoodRadius: number,
  hoodHeight: number,
  target: readonly [number, number, number],
): RotatingHoodRig {
  const pivot = new THREE.Group();
  pivot.position.set(pos[0], pos[1], pos[2]);

  const stoneMat = getCh3Material('stone').clone();
  const darkStone = getCh3Material('stoneDark').clone();
  const brassMat = getCh3Material('bronzeLit').clone();

  // Curved parabolic stone acoustic reflector behind the bell (+Z side, projecting sound toward -Z)
  const hoodGeo = new THREE.CylinderGeometry(
    hoodRadius,
    hoodRadius * 1.05,
    hoodHeight,
    14,
    1,
    true,
    -Math.PI * 0.45,
    Math.PI * 0.9,
  );
  const hood = new THREE.Mesh(hoodGeo, stoneMat);
  hood.material.side = THREE.DoubleSide;
  hood.position.set(0, 2.55, 0);
  pivot.add(hood);

  // Molded top & bottom stone arch ribs reinforcing the parabolic shell
  for (const ry of [2.55 - hoodHeight * 0.48, 2.55 + hoodHeight * 0.48]) {
    const archRib = new THREE.Mesh(new THREE.TorusGeometry(hoodRadius * 1.01, 0.09, 6, 16, Math.PI * 0.9), darkStone);
    archRib.rotation.x = Math.PI / 2;
    archRib.rotation.z = Math.PI * 0.05;
    archRib.position.y = ry;
    pivot.add(archRib);
  }

  // Stone hood rim ribs & rotating turntable ring
  const ring = new THREE.Mesh(new THREE.TorusGeometry(hoodRadius * 0.92, 0.12, 8, 24), darkStone);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.98;
  pivot.add(ring);

  // Brass directional pointer on the front (-Z) of the hood base
  const pointer = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.72, 6), brassMat);
  pointer.rotation.x = -Math.PI / 2;
  pointer.position.set(0, 1.08, -hoodRadius * 1.02);
  pivot.add(pointer);

  // Acoustic aim sightline pointing from bell center directly to CHASM_TARGET when aligned
  const originY = pos[1] + bellYOffset - 0.65 * bellScale;
  const dx = target[0] - pos[0];
  const dy = target[1] - originY;
  const dz = target[2] - pos[2];
  const horizDist = Math.hypot(dx, dz);
  const guideLen = Math.hypot(horizDist, dy);
  const guideGeo = new THREE.CylinderGeometry(0.06, 0.32, guideLen, 10, 1, true);
  guideGeo.rotateX(Math.PI / 2);
  guideGeo.translate(0, 0, -guideLen / 2);
  const guideMat = new THREE.MeshBasicMaterial({
    color: 0xd4eef7,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
  });
  const guide = new THREE.Mesh(guideGeo, guideMat);
  guide.position.set(0, bellYOffset - 0.65 * bellScale, 0);
  guide.rotation.x = Math.atan2(dy, horizDist);
  pivot.add(guide);

  const bell = buildBronzeBell(bellScale);
  bell.position.set(pos[0], pos[1] + bellYOffset, pos[2]);

  return { pivot, guide, guideMat, bell };
}

export class TerraceArt {
  readonly root = new THREE.Group();
  private readonly seaWater: Water;
  private readonly alcoveWater: THREE.Mesh;
  private readonly sluiceWheel: THREE.Mesh;
  private readonly sluiceLamps: THREE.Mesh[] = [];
  private readonly eastRig: RotatingHoodRig;
  private readonly westRig: RotatingHoodRig;
  private readonly bassBell: THREE.Group;
  private readonly pullCord: THREE.Group;

  private readonly rings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }> = [];
  private readonly fogWallPanels: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; baseX: number; dir: number }> = [];
  private readonly abutmentBar: THREE.Mesh;
  private readonly spectralBridge = new THREE.Group();
  private readonly spectralMats: Array<THREE.MeshStandardMaterial | THREE.MeshBasicMaterial> = [];

  private readonly disposables: Array<{ dispose(): void }> = [];
  private time = 0;
  private wheelAngle = 0;
  private bassSoloRing = 0;

  constructor(assets: AssetLoader, puzzles: TerracePuzzles) {
    // 1. Animated outer sea water
    this.seaWater = new Water(760, 48, 0x2a4854, 0.16);
    this.seaWater.position.set(0, 0.35, -55);
    this.seaWater.setDetail(
      assets.has(WATER_NORMAL_KEY) ? assets.getTexture(WATER_NORMAL_KEY) : null,
      assets.has(RAIN_RIPPLE_KEY) ? assets.getTexture(RAIN_RIPPLE_KEY) : null,
    );
    this.root.add(this.seaWater);

    // 2. Tidal Alcove basin water (submerges lower bass bell at high water, drains cleanly below y = 6.0)
    const alcoveWaterMat = new THREE.MeshStandardMaterial({
      color: 0x264450,
      roughness: 0.2,
      metalness: 0.15,
      transparent: true,
      opacity: 0.86,
    });
    this.alcoveWater = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.25, 5.4), alcoveWaterMat);
    this.alcoveWater.position.set(12.0, puzzles.alcoveWaterLevel, -72.0);
    this.root.add(this.alcoveWater);

    // 3. Alcove Sluice Wheel on terrace top overlooking the bass bell alcove
    const stoneDark = getCh3Material('stoneDark').clone();
    const ironMat = getCh3Material('iron').clone();
    const pedestal = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.1, 1.0), stoneDark);
    pedestal.position.set(ALCOVE_SLUICE_POS[0], ALCOVE_SLUICE_POS[1] + 0.55, ALCOVE_SLUICE_POS[2]);
    const pedCap = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.14, 1.16), getCh3Material('stone').clone());
    pedCap.position.set(ALCOVE_SLUICE_POS[0], ALCOVE_SLUICE_POS[1] + 1.14, ALCOVE_SLUICE_POS[2]);
    this.root.add(pedestal, pedCap);

    const wheelGroup = new THREE.Group();
    wheelGroup.position.set(ALCOVE_SLUICE_POS[0], ALCOVE_SLUICE_POS[1] + 1.25, ALCOVE_SLUICE_POS[2] - 0.52);
    this.sluiceWheel = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 8, 20), ironMat);
    for (let i = 0; i < 4; i++) {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.82, 6), ironMat);
      spoke.rotation.z = (i * Math.PI) / 4;
      this.sluiceWheel.add(spoke);
    }
    wheelGroup.add(this.sluiceWheel);
    this.root.add(wheelGroup);

    for (let i = 0; i < 2; i++) {
      const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0x56646b }),
      );
      lamp.position.set(ALCOVE_SLUICE_POS[0] - 0.22 + i * 0.44, ALCOVE_SLUICE_POS[1] + 1.22, ALCOVE_SLUICE_POS[2]);
      this.root.add(lamp);
      this.sluiceLamps.push(lamp);
    }

    // 4. East & West Rotating Acoustic Hoods + Bells
    this.eastRig = buildRotatingHoodRig(EAST_BELL_POS, 3.8, 0.95, 1.55, 2.8, CHASM_TARGET);
    this.eastRig.pivot.rotation.y = puzzles.eastHoodYaw;
    this.root.add(this.eastRig.pivot, this.eastRig.bell);

    this.westRig = buildRotatingHoodRig(WEST_BELL_POS, 4.2, 1.15, 1.7, 3.0, CHASM_TARGET);
    this.westRig.pivot.rotation.y = puzzles.westHoodYaw;
    this.root.add(this.westRig.pivot, this.westRig.bell);

    // 5. Lower Tidal Alcove Bass Bell
    this.bassBell = buildBronzeBell(1.55);
    this.bassBell.position.set(BASS_BELL_POS[0], BASS_BELL_POS[1], BASS_BELL_POS[2]);
    this.root.add(this.bassBell);

    // 6. Three expanding mist shockwave rings (East, West, Bass)
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xdff5ff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.1, 8, 28), mat);
      mesh.visible = false;
      this.root.add(mesh);
      this.rings.push({ mesh, mat });
    }

    // 7. Watch House interior: Shen Po's open logbook + Father's stopped pocket watch + dim warm lantern
    const logTex = makeLogbookTexture();
    this.disposables.push(logTex);
    const logbook = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.05, 0.62),
      new THREE.MeshStandardMaterial({ map: logTex, roughness: 0.85 }),
    );
    logbook.position.set(WATCH_LOG_POS[0], WATCH_LOG_POS[1] + 0.03, WATCH_LOG_POS[2] + 0.12);
    logbook.rotation.y = 0.08;
    this.root.add(logbook);

    // Father's stopped brass pocket watch resting beside the logbook
    const watchBrass = new THREE.MeshStandardMaterial({ color: 0xc29c59, roughness: 0.3, metalness: 0.78 });
    const watchFace = new THREE.MeshStandardMaterial({ color: 0xe6decb, roughness: 0.6 });
    const watch = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.035, 16), watchBrass);
    watch.position.set(WATCH_LOG_POS[0] + 0.05, WATCH_LOG_POS[1] + 0.02, WATCH_LOG_POS[2] - 0.36);
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.04, 16), watchFace);
    dial.position.copy(watch.position);
    this.root.add(watch, dial);

    const deskLantern = cloneProp(assets, 'prop-lantern-brass');
    if (deskLantern) {
      deskLantern.position.set(WATCH_LOG_POS[0] - 0.15, WATCH_LOG_POS[1], WATCH_LOG_POS[2] - 0.65);
      this.root.add(deskLantern);
    }
    const deskLight = new THREE.PointLight(0xffc985, 2.2, 8.5, 1.8);
    deskLight.position.set(WATCH_LOG_POS[0] + 0.1, WATCH_LOG_POS[1] + 0.6, WATCH_LOG_POS[2] - 0.45);
    this.root.add(deskLight);

    // 8. Stele Cloister Sea-Lane Bell Chart plaque mounted on southernmost stele
    const chartTex = makeChartTexture();
    this.disposables.push(chartTex);
    const chartPlaque = new THREE.Mesh(
      new THREE.PlaneGeometry(1.05, 1.32),
      new THREE.MeshStandardMaterial({ map: chartTex, roughness: 0.8 }),
    );
    chartPlaque.rotation.y = Math.PI / 2;
    chartPlaque.position.set(STELE_CHART_POS[0] - 0.1, STELE_CHART_POS[1] + 0.35, STELE_CHART_POS[2]);
    this.root.add(chartPlaque);

    // 9. Lookout Pavilion Master Chime Pull-Cord
    this.pullCord = new THREE.Group();
    this.pullCord.position.set(CHIME_CORD_POS[0], CHIME_CORD_POS[1], CHIME_CORD_POS[2]);
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0x8a795e, roughness: 0.92 });
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.75, 8), ropeMat);
    cord.position.y = 2.8;
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.03, 8, 16), watchBrass);
    handle.position.y = 1.35;
    this.pullCord.add(cord, handle);
    this.root.add(this.pullCord);

    // 10. Chasm Fog Wall (dense cold-white barrier before 3-bell resonance) + Abutment Barrier Bar
    const barMat = new THREE.MeshStandardMaterial({ color: 0x4c4239, roughness: 0.85 });
    this.abutmentBar = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.18, 0.16), barMat);
    this.abutmentBar.position.set(0, 11.92, -64.4);
    this.root.add(this.abutmentBar);

    const fogLayers: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
      [-2.8, 13.8, -66.0, 9.5, 9.0, -1],
      [2.8, 14.0, -66.6, 9.5, 9.0, 1],
      [-3.2, 14.2, -69.5, 11.0, 10.0, -1],
      [3.2, 14.2, -70.2, 11.0, 10.0, 1],
      [-2.6, 13.8, -73.8, 10.5, 9.5, -1],
      [2.6, 14.0, -74.4, 10.5, 9.5, 1],
    ];
    const mistMap = getSoftMistTexture();
    for (const [fx, fy, fz, fw, fh, dir] of fogLayers) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xcfdce0,
        ...(mistMap ? { map: mistMap } : {}),
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(fw * 1.35, fh * 1.3), mat);
      mesh.position.set(fx, fy, fz);
      this.root.add(mesh);
      this.fogWallPanels.push({ mesh, mat, baseX: fx, dir });
    }

    // 11. Spectral Old Bridge (雾中显形的旧连桥, fades in across z = -64.0..-77.2 at y = 11.0)
    const spectralDeckMat = new THREE.MeshStandardMaterial({
      color: 0x99b3bd,
      emissive: 0x6ea0b2,
      emissiveIntensity: 0.45,
      roughness: 0.6,
      transparent: true,
      opacity: 0,
    });
    const spectralRibMat = new THREE.MeshBasicMaterial({
      color: 0xd9f1fa,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.spectralMats.push(spectralDeckMat, spectralRibMat);

    // Bridge deck planks spanning z = -64.2..-77.0
    for (let i = 0; i < 16; i++) {
      const pz = -64.6 - i * 0.8;
      const plank = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.22, 0.64), spectralDeckMat);
      plank.position.set(0, 10.89, pz);
      this.spectralBridge.add(plank);
    }
    // Side balustrades & spectral stone posts
    for (const sx of [-2.05, 2.05]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 13.0), spectralRibMat);
      rail.position.set(sx, 11.92, -70.6);
      this.spectralBridge.add(rail);
      for (const pz of [-65.2, -68.0, -70.8, -73.5, -76.2]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.15, 0.22), spectralDeckMat);
        post.position.set(sx, 11.45, pz);
        this.spectralBridge.add(post);
      }
    }
    // Twin luminous mist-arches cradling the broken stone piers below
    for (const sx of [-1.9, 1.9]) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(6.4, 0.16, 8, 24, Math.PI), spectralRibMat);
      arch.rotation.y = Math.PI / 2;
      arch.position.set(sx, 6.2, -70.6);
      this.spectralBridge.add(arch);
    }
    this.spectralBridge.visible = false;
    this.root.add(this.spectralBridge);

    // 12. Subtle terrace props (rope coil, weathered crates & barrels near watch house & east bell)
    const propPlacements: ReadonlyArray<readonly [string, readonly [number, number, number], number, number]> = [
      ['prop-rope-coil-a', [10.4, 11.0, -59.5], 0.4, 1.0],
      ['prop-barrel-a', [-9.8, 11.0, -50.2], 0.2, 1.0],
      ['prop-crate-a', [-10.2, 11.0, -55.4], -0.3, 1.0],
      ['prop-rope-coil-a', [-2.2, 11.0, -59.8], 1.1, 0.9],
    ];
    for (const [key, pos, rotY, sc] of propPlacements) {
      const prop = cloneProp(assets, key);
      if (!prop) continue;
      prop.position.set(pos[0], pos[1], pos[2]);
      prop.rotation.y = rotY;
      prop.scale.setScalar(sc);
      this.root.add(prop);
    }

    this.sync(puzzles, 0, null);
  }

  triggerBassSoloRing(): void {
    this.bassSoloRing = 1.0;
  }

  sync(puzzles: TerracePuzzles, dt: number, activeMechanism: 'eastHood' | 'westHood' | null): void {
    this.time += dt;
    this.seaWater.update(dt);

    // Alcove water level & subtle wave bob
    this.alcoveWater.position.y = puzzles.alcoveWaterLevel + Math.sin(this.time * 1.9) * 0.03;

    // Alcove sluice wheel spin & status lamps
    if (puzzles.alcoveTransitioning) {
      this.wheelAngle += dt * (puzzles.alcoveDrained ? -3.0 : 3.0);
    }
    this.sluiceWheel.rotation.z = this.wheelAngle;
    const lamp0Mat = this.sluiceLamps[0]?.material as THREE.MeshBasicMaterial | undefined;
    const lamp1Mat = this.sluiceLamps[1]?.material as THREE.MeshBasicMaterial | undefined;
    if (lamp0Mat) lamp0Mat.color.setHex(puzzles.alcoveDrained ? 0x3b484f : 0x6ea8c4);
    if (lamp1Mat) lamp1Mat.color.setHex(puzzles.bassBellFree ? 0xd9f2ff : 0x3b484f);

    // Smooth hood rotation interpolation
    const lerpAngle = (cur: number, tgt: number): number => {
      let d = tgt - cur;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      return cur + d * Math.min(1, dt * 8);
    };
    if (dt === 0) {
      this.eastRig.pivot.rotation.y = puzzles.eastHoodYaw;
      this.westRig.pivot.rotation.y = puzzles.westHoodYaw;
    } else {
      this.eastRig.pivot.rotation.y = lerpAngle(this.eastRig.pivot.rotation.y, puzzles.eastHoodYaw);
      this.westRig.pivot.rotation.y = lerpAngle(this.westRig.pivot.rotation.y, puzzles.westHoodYaw);
    }

    // Aim sightlines: crisp & bright when editing that hood or when aligned
    this.eastRig.guideMat.opacity = activeMechanism === 'eastHood' ? 0.42 : puzzles.eastAligned ? 0.24 : 0.1;
    this.eastRig.guideMat.color.setHex(puzzles.eastAligned ? 0xe5f8ff : 0xa5c3cf);
    this.westRig.guideMat.opacity = activeMechanism === 'westHood' ? 0.42 : puzzles.westAligned ? 0.24 : 0.1;
    this.westRig.guideMat.color.setHex(puzzles.westAligned ? 0xe5f8ff : 0xa5c3cf);

    // Bell swing animations & expanding mist shockwave rings
    if (this.bassSoloRing > 0) {
      this.bassSoloRing = Math.max(0, this.bassSoloRing - dt * 0.7);
    }
    const p = puzzles.chimeProgress;
    const swing = (t: number, amp: number): number => (t > 0 && t < 1 ? Math.sin(t * Math.PI * 5) * (1 - t) * amp : 0);

    const eastT = puzzles.chimeActive ? Math.min(1, p * 1.25) : 0;
    const westT = puzzles.chimeActive ? Math.max(0, Math.min(1, (p - 0.16) * 1.3)) : 0;
    const bassT = puzzles.chimeActive ? Math.max(0, Math.min(1, (p - 0.34) * 1.4)) : 0;

    this.eastRig.bell.rotation.z = swing(eastT, 0.24);
    this.westRig.bell.rotation.z = swing(westT, 0.24);
    const bassAmp = puzzles.bassBellFree ? 0.22 : 0.04;
    this.bassBell.rotation.z = swing(bassT, bassAmp) + swing(1 - this.bassSoloRing, bassAmp);

    // Pull cord tug visual
    this.pullCord.position.y = CHIME_CORD_POS[1] - (puzzles.chimeActive && p < 0.2 ? Math.sin((p / 0.2) * Math.PI) * 0.28 : 0);

    // Position the 3 traveling mist rings
    const updateRing = (
      idx: number,
      t: number,
      origin: readonly [number, number, number],
      yaw: number,
      dist: number,
      muffled: boolean,
    ): void => {
      const r = this.rings[idx];
      if (!r) return;
      if (t <= 0 || t >= 1) {
        r.mesh.visible = false;
        return;
      }
      r.mesh.visible = true;
      if (muffled) {
        // Small flat water ripple around submerged bass bell
        r.mesh.position.set(origin[0], puzzles.alcoveWaterLevel + 0.18, origin[2]);
        r.mesh.rotation.set(Math.PI / 2, 0, 0);
        r.mesh.scale.setScalar(0.8 + t * 1.6);
        r.mat.opacity = (1 - t) * 0.35;
      } else {
        const dirX = -Math.sin(yaw);
        const dirZ = -Math.cos(yaw);
        r.mesh.position.set(
          origin[0] + dirX * dist * t,
          origin[1] + (CHASM_TARGET[1] - origin[1]) * t,
          origin[2] + dirZ * dist * t,
        );
        r.mesh.rotation.set(0, yaw, 0);
        r.mesh.scale.setScalar(0.75 + t * 2.8);
        r.mat.opacity = Math.sin(t * Math.PI) * 0.65;
      }
    };

    const eastOrigin: readonly [number, number, number] = [EAST_BELL_POS[0], EAST_BELL_POS[1] + 3.0, EAST_BELL_POS[2]];
    const westOrigin: readonly [number, number, number] = [WEST_BELL_POS[0], WEST_BELL_POS[1] + 3.4, WEST_BELL_POS[2]];
    const bassOrigin: readonly [number, number, number] = [BASS_BELL_POS[0], BASS_BELL_POS[1] - 0.8, BASS_BELL_POS[2]];
    const bassYaw = aimYaw(BASS_BELL_POS, CHASM_TARGET);

    updateRing(0, eastT, eastOrigin, puzzles.eastHoodYaw, 23.0, false);
    updateRing(1, westT, westOrigin, puzzles.westHoodYaw, 17.5, false);
    updateRing(2, bassT, bassOrigin, bassYaw, 13.0, !puzzles.bassBellFree);

    // Chasm Fog Wall parting & Spectral Old Bridge reveal
    const bp = puzzles.bridgeProgress;
    for (const panel of this.fogWallPanels) {
      panel.mesh.visible = bp < 0.98;
      panel.mesh.position.x = panel.baseX + panel.dir * bp * 12.0 + Math.sin(this.time * 0.4 + panel.baseX) * 0.35;
      panel.mat.opacity = 0.62 * Math.max(0, 1 - bp * 1.15);
    }

    this.abutmentBar.visible = !puzzles.bridgeWalkable;
    this.spectralBridge.visible = bp > 0.02;
    if (bp > 0.02) {
      const deckMat = this.spectralMats[0] as THREE.MeshStandardMaterial;
      const ribMat = this.spectralMats[1] as THREE.MeshBasicMaterial;
      deckMat.opacity = Math.min(0.92, bp * 1.05);
      ribMat.opacity = Math.min(0.7, bp * 0.85);
    }
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}
