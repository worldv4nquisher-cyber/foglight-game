import * as THREE from 'three';
import type { Game } from '@/core/Game';
import type { Ambience } from '@/levels/ambience';
import { disposeObject3D } from '@/core/dispose';
import type { CameraFollowSystem } from '@/systems/CameraFollowSystem';
import { CameraTrack, makePose } from '@/systems/camera/CameraTrack';
import { CutsceneClock } from '@/systems/cutscene/CutsceneClock';
import { CutscenePlayer, sampleShots, shotAt, type CutsceneEnd, type Shot, type ShotKey } from '@/systems/cutscene/CutscenePlayer';
import { ENDING_MUSIC, ENDING_SKIP_FADE_SEC } from '@/systems/audio/endingMusic';
import {
  CH3_ENDING_CUE_LIST,
  CH3_ENDING_ID,
  CH3_ENDING_SUBTITLES,
  CH3_ENDING_T,
  CH3_FOG_OPEN_K,
  ch3FadeAt,
  ch3FogOpenAt,
  ch3GhostOpacityAt,
  ch3NorthTowerAt,
  ch3SouthLightsAt,
} from '@/content/cutscenes/ch3Ending';

export interface Ch3EndingHost {
  game: Game;
  soundscape?: Ambience;
  scene: THREE.Scene;
  cameraFollow: CameraFollowSystem;
  alive(): boolean;
  onComplete(): Promise<void>;
}

interface DistantBeaconVisual {
  core: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  halo: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  beam: THREE.Group;
}

export class Ch3Ending {
  readonly clock: CutsceneClock;
  readonly player: CutscenePlayer;
  readonly shots: Shot[];
  readonly cam = new THREE.PerspectiveCamera(48, 1, 0.1, 1000);
  private readonly propsRoot = new THREE.Group();
  private readonly ghostMats: THREE.MeshBasicMaterial[] = [];
  private readonly ghostLights: THREE.PointLight[] = [];
  private readonly ghostGroup = new THREE.Group();
  private readonly southBeacons: DistantBeaconVisual[] = [];
  private readonly northMats: THREE.MeshBasicMaterial[] = [];
  private readonly northGroup = new THREE.Group();
  private readonly pose = makePose();
  private fogBase = 0.008;
  private started = false;
  private skipFade: { from: number; t0: number } | null = null;
  private finishing = false;
  private offs: Array<() => void> = [];
  endedBy: CutsceneEnd | null = null;

  constructor(private readonly h: Ch3EndingHost) {
    const { game } = h;
    this.clock = new CutsceneClock({
      audio: () => null,
      now: () => performance.now(),
      paused: () => game.isPaused,
    });
    const cues = CH3_ENDING_CUE_LIST.map(([id, at]) => ({ id, at, run: () => this.onCue(id) }));
    this.player = new CutscenePlayer({
      id: CH3_ENDING_ID,
      duration: CH3_ENDING_T.end,
      cues,
      clock: this.clock,
      onUpdate: (t) => this.step(t),
      onFinish: (how) => this.finish(how),
    });
    this.cam.name = 'ch3-ending-cam';
    this.shots = this.buildShots();
    this.propsRoot.name = 'ch3-ending-props';
    this.propsRoot.visible = false;

    this.buildChapelGhostVision();
    this.buildSouthBeacons();
    this.buildNorthIceHorizon();

    h.scene.add(this.cam, this.propsRoot);
  }

  get active(): boolean {
    return (this.started && !this.player.done) || this.skipFade !== null;
  }

  get t(): number {
    return this.player.t;
  }

  get lensRotating(): boolean {
    return this.active && !this.endedBy && this.t < CH3_ENDING_T.chapelVision;
  }

  get shot(): string | null {
    return this.player.t >= CH3_ENDING_T.chapelVision ? (shotAt(this.shots, this.player.t)?.name ?? null) : null;
  }

  start(): void {
    if (this.started || this.finishing) return;
    this.started = true;
    const { game, scene } = this.h;
    this.fogBase = scene.fog instanceof THREE.FogExp2 ? scene.fog.density : 0.008;
    this.propsRoot.visible = true;
    game.ui.hud.setPrompt(null);
    game.ui.hud.setPuzzleBar(null);
    game.ui.hud.hide();
    game.ui.subtitles.track.setTimeline(CH3_ENDING_SUBTITLES);
    this.startMusic();
    this.offs.push(
      game.ui.skip.register(
        {
          id: CH3_ENDING_ID,
          active: () => this.started && !this.player.done && !this.finishing,
          onSkip: () => this.player.skip(),
        },
        performance.now(),
      ),
    );
    this.player.update();
  }

  update(dt: number): void {
    if (this.skipFade) {
      const k = Math.min(1, (performance.now() - this.skipFade.t0) / (ENDING_SKIP_FADE_SEC * 1000));
      this.h.game.ui.fade.set(this.skipFade.from + (1 - this.skipFade.from) * k);
      if (k >= 1) {
        this.skipFade = null;
        void this.complete();
      }
      return;
    }
    if (!this.started || this.player.done) return;
    for (let i = 0; i < this.southBeacons.length; i++) {
      this.southBeacons[i]!.beam.rotation.y += dt * (0.24 + i * 0.06);
    }
    this.player.update();
  }

  dispose(): void {
    for (const off of this.offs.splice(0)) off();
    this.skipFade = null;
    this.h.game.ui.subtitles.track.clear();
    this.h.cameraFollow.stopCutscene();
    this.cam.removeFromParent();
    this.propsRoot.removeFromParent();
    disposeObject3D(this.propsRoot);
    if (!this.h.game.assets.loadedGroups.includes('s3')) {
      this.h.game.assets.unload(ENDING_MUSIC);
    }
  }

  private startMusic(): void {
    const { audio, assets } = this.h.game;
    void assets.loadAudio(ENDING_MUSIC).then((buf) => {
      if (!buf || !this.h.alive() || this.finishing) return;
      audio.playMusic(buf, { key: ENDING_MUSIC, loop: false, fadeIn: 0.4, crossfade: 0.4 });
    });
  }

  private onCue(id: (typeof CH3_ENDING_CUE_LIST)[number][0]): void {
    if (id === 'bell_echo') {
      this.h.soundscape?.play('sfx-tide-bell-ring', 0.43, 0.74, -0.16);
      return;
    }
    if (id === 'three_lights') this.h.soundscape?.play('sfx-beam-connect', 0.36, 0.8);
    if (id === 'north_ice') this.h.soundscape?.play('amb-foghorn-far', 0.48, 0.78, 0.37);
    if (id === 'chapel_vision') {
      this.h.soundscape?.play('sfx-tide-bell-ring', 0.2, 1.25, 0.35);
      const { cameraFollow } = this.h;
      this.applyCamera(CH3_ENDING_T.chapelVision);
      void cameraFollow.playCutscene(
        new CameraTrack({
          name: CH3_ENDING_ID,
          node: this.cam,
          duration: CH3_ENDING_T.end + 10,
          skippable: false,
          ease: false,
          clock: () => this.player.t,
        }),
      );
    }
  }

  private step(t: number): void {
    const { scene, game } = this.h;
    game.ui.subtitles.track.playAt(t);

    if (scene.fog instanceof THREE.FogExp2) {
      const k = ch3FogOpenAt(t);
      scene.fog.density = this.fogBase * (1 + (CH3_FOG_OPEN_K - 1) * k);
    }

    // 昔日礼拜堂屋顶、亮着风灯的石廊与渔船虚影（极淡、半透明、一闪即逝）
    const ghost = ch3GhostOpacityAt(t);
    this.ghostGroup.visible = ghost > 0.01;
    for (const mat of this.ghostMats) {
      const base = (mat.userData.baseOpacity as number | undefined) ?? 0.28;
      mat.opacity = base * ghost;
    }
    for (const light of this.ghostLights) {
      light.intensity = 10 * ghost;
    }

    // 南方两座暖灯（第一章归岸岛 + 第二章裂湾村）
    const south = ch3SouthLightsAt(t);
    const pulse = 0.92 + Math.sin(t * 2.0) * 0.08;
    for (const b of this.southBeacons) {
      b.core.material.opacity = south * pulse;
      b.halo.material.opacity = south * 0.36 * pulse;
      b.beam.visible = south > 0.05;
    }

    // 北方外海浮冰与孤高冷白灯塔剪影
    const north = ch3NorthTowerAt(t);
    this.northGroup.visible = north > 0.01;
    for (const mat of this.northMats) {
      const base = (mat.userData.baseOpacity as number | undefined) ?? 0.85;
      mat.opacity = base * north;
    }

    if (t >= CH3_ENDING_T.chapelVision) this.applyCamera(t);

    const fade = ch3FadeAt(t);
    if (fade > 0) game.ui.fade.set(fade);
  }

  private applyCamera(t: number): void {
    sampleShots(this.shots, t, this.pose);
    this.cam.position.copy(this.pose.position);
    this.cam.quaternion.copy(this.pose.quaternion);
    this.cam.fov = this.pose.fov;
    this.cam.updateProjectionMatrix();
  }

  private finish(how: CutsceneEnd): void {
    if (this.finishing) return;
    this.finishing = true;
    this.endedBy = how;
    for (const off of this.offs.splice(0)) off();
    const { game } = this.h;
    if (how === 'skip') {
      game.events.emit('cutscene:skip', { id: CH3_ENDING_ID });
      if (game.audio.musicKey === ENDING_MUSIC) game.audio.stopMusic(ENDING_SKIP_FADE_SEC);
      game.ui.subtitles.track.clear();
      this.skipFade = { from: game.ui.fade.opacity, t0: performance.now() };
      return;
    }
    game.ui.fade.set(1);
    void this.complete();
  }

  private async complete(): Promise<void> {
    const { game, cameraFollow } = this.h;
    game.ui.subtitles.track.clear();
    cameraFollow.stopCutscene();
    if (!this.h.alive()) return;
    await this.h.onComplete();
  }

  private buildShots(): Shot[] {
    const k = (pos: [number, number, number], look: [number, number, number], fov: number): ShotKey => ({
      position: new THREE.Vector3(...pos),
      lookAt: new THREE.Vector3(...look),
      fov,
    });
    return [
      {
        name: 'chapel-vision',
        start: CH3_ENDING_T.chapelVision,
        end: CH3_ENDING_T.threeLights,
        from: k([18, 36, -62], [0, 7, -14], 50),
        to: k([-14, 24, -44], [0, 5.5, -8], 48),
        ease: 'linear',
      },
      {
        name: 'three-lights',
        start: CH3_ENDING_T.threeLights,
        end: CH3_ENDING_T.northIce,
        from: k([10, 38, -76], [-26, 18, 128], 42),
        to: k([16, 40, -72], [4, 16, 136], 40),
        ease: 'out',
      },
      {
        name: 'north-ice',
        start: CH3_ENDING_T.northIce,
        end: CH3_ENDING_T.pullBack,
        from: k([-9, 38.5, -96], [22, 16, -268], 38),
        to: k([-14, 41, -102], [22, 18, -268], 35),
        ease: 'out',
      },
      {
        name: 'pull-back',
        start: CH3_ENDING_T.pullBack,
        end: CH3_ENDING_T.end,
        from: k([30, 52, -52], [0, 26, -104], 52),
        to: k([46, 66, -34], [0, 24, -118], 55),
        ease: 'out',
      },
    ];
  }

  /** 半沉礼拜堂上空的短暂虚影：完好尖顶屋脊、风灯石廊暖点与三艘出海渔船轮廓 */
  private buildChapelGhostVision(): void {
    this.ghostGroup.visible = false;
    const makeMat = (color: number, baseOpacity: number): THREE.MeshBasicMaterial => {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      mat.userData.baseOpacity = baseOpacity;
      this.ghostMats.push(mat);
      return mat;
    };

    const roofMat = makeMat(0xffe7bd, 0.24);
    const ribMat = makeMat(0xfff0d4, 0.34);
    const lanternMat = makeMat(0xffc978, 0.85);
    const boatMat = makeMat(0xffe2b0, 0.32);

    // 昔日完好礼拜堂双坡屋顶虚影（覆于沉廊 z = -22..+4）
    const roofGeo = new THREE.PlaneGeometry(11.5, 26);
    const leftRoof = new THREE.Mesh(roofGeo, roofMat);
    leftRoof.position.set(-4.6, 10.6, -9);
    leftRoof.rotation.set(-Math.PI / 2, 0.56, 0);
    const rightRoof = new THREE.Mesh(roofGeo, roofMat);
    rightRoof.position.set(4.6, 10.6, -9);
    rightRoof.rotation.set(-Math.PI / 2, -0.56, 0);
    this.ghostGroup.add(leftRoof, rightRoof);

    // 屋脊与拱肋亮线
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.35, 26.4), ribMat);
    ridge.position.set(0, 13.7, -9);
    this.ghostGroup.add(ridge);
    for (let i = 0; i < 6; i++) {
      const z = -20 + i * 4.4;
      const arch = new THREE.Mesh(new THREE.TorusGeometry(6.2, 0.14, 6, 20, Math.PI), ribMat);
      arch.position.set(0, 7.6, z);
      this.ghostGroup.add(arch);
    }

    // 东西石廊风灯微光
    const orbGeo = new THREE.SphereGeometry(0.32, 10, 8);
    for (const sx of [-9.4, 9.4]) {
      for (const z of [-18, -10, -2, 6]) {
        const orb = new THREE.Mesh(orbGeo, lanternMat);
        orb.position.set(sx, 4.4, z);
        this.ghostGroup.add(orb);
      }
      const light = new THREE.PointLight(0xffcb78, 0, 22);
      light.position.set(sx, 4.6, -8);
      this.ghostLights.push(light);
      this.ghostGroup.add(light);
    }

    // 潟湖上三艘准备出海的渔船虚影
    const boatPositions: Array<[number, number, number]> = [
      [-14.5, 0.9, 12.0],
      [15.5, 0.9, 9.5],
      [4.0, 0.9, 22.5],
    ];
    const hullGeo = new THREE.BoxGeometry(1.7, 0.75, 4.4);
    const mastGeo = new THREE.CylinderGeometry(0.06, 0.08, 3.6, 6);
    const sailGeo = new THREE.PlaneGeometry(1.8, 2.5);
    for (let i = 0; i < boatPositions.length; i++) {
      const [bx, by, bz] = boatPositions[i]!;
      const boat = new THREE.Group();
      boat.position.set(bx, by, bz);
      boat.rotation.y = (i - 1) * 0.42;
      const hull = new THREE.Mesh(hullGeo, boatMat);
      const mast = new THREE.Mesh(mastGeo, ribMat);
      mast.position.set(0, 1.9, -0.3);
      const sail = new THREE.Mesh(sailGeo, roofMat);
      sail.position.set(0.15, 2.1, -0.2);
      sail.rotation.y = 0.25;
      const bowLamp = new THREE.Mesh(orbGeo, lanternMat);
      bowLamp.scale.setScalar(0.65);
      bowLamp.position.set(0, 1.15, -2.0);
      boat.add(hull, mast, sail, bowLamp);
      this.ghostGroup.add(boat);
    }

    this.propsRoot.add(this.ghostGroup);
  }

  /** 南方海雾中的两座暖灯：第一章归岸岛 + 第二章裂湾村 */
  private buildSouthBeacons(): void {
    const sites: Array<{ pos: [number, number, number]; scale: number }> = [
      { pos: [-54, 0, 128], scale: 1.0 },
      { pos: [42, 0, 148], scale: 0.92 },
    ];
    const silMat = new THREE.MeshBasicMaterial({ color: 0x202b32 });
    const coneGeo = new THREE.ConeGeometry(4.4, 42, 14, 1, true);
    coneGeo.translate(0, -21, 0);
    coneGeo.rotateZ(Math.PI / 2);

    for (const site of sites) {
      const g = new THREE.Group();
      g.position.set(...site.pos);
      g.scale.setScalar(site.scale);
      const rock = new THREE.Mesh(new THREE.CylinderGeometry(7, 11, 7, 10), silMat);
      rock.position.y = 3;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.9, 15, 10), silMat);
      shaft.position.y = 13.5;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(1.6, 2.0, 10), silMat);
      cap.position.y = 23.0;
      const core = new THREE.Mesh(
        new THREE.SphereGeometry(1.05, 14, 10),
        new THREE.MeshBasicMaterial({ color: 0xffc472, transparent: true, opacity: 0, fog: false }),
      );
      core.position.y = 21.6;
      const halo = new THREE.Mesh(
        new THREE.SphereGeometry(3.4, 14, 10),
        new THREE.MeshBasicMaterial({ color: 0xffb762, transparent: true, opacity: 0, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      halo.position.y = 21.6;

      const beam = new THREE.Group();
      beam.position.y = 21.6;
      beam.visible = false;
      const coneMat = new THREE.MeshBasicMaterial({
        color: 0xffbe6b,
        transparent: true,
        opacity: 0.16,
        fog: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const b1 = new THREE.Mesh(coneGeo, coneMat);
      const b2 = new THREE.Mesh(coneGeo, coneMat);
      b2.rotation.y = Math.PI;
      beam.add(b1, b2);

      g.add(rock, shaft, cap, core, halo, beam);
      this.propsRoot.add(g);
      this.southBeacons.push({ core, halo, beam });
    }
  }

  /** 北方外海浮冰与孤高冷白灯塔剪影（铺垫第四章） */
  private buildNorthIceHorizon(): void {
    this.northGroup.visible = false;
    const makeNorthMat = (color: number, baseOpacity: number, additive = false): THREE.MeshBasicMaterial => {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0,
        fog: false,
        depthWrite: !additive,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
      mat.userData.baseOpacity = baseOpacity;
      this.northMats.push(mat);
      return mat;
    };

    const iceMat = makeNorthMat(0xc8dce8, 0.72);
    const floes: Array<[number, number, number, number, number]> = [
      [-18, 0.5, -196, 14, 8],
      [14, 0.5, -208, 18, 10],
      [42, 0.5, -218, 16, 9],
      [-4, 0.5, -234, 22, 11],
      [34, 0.5, -244, 24, 12],
      [8, 0.5, -258, 18, 9],
    ];
    for (const [fx, fy, fz, fw, fd] of floes) {
      const floe = new THREE.Mesh(new THREE.CylinderGeometry(fw * 0.45, fw * 0.55, 1.1, 7), iceMat);
      floe.scale.set(1, 1, fd / fw);
      floe.position.set(fx, fy, fz);
      floe.rotation.y = fx * 0.13;
      this.northGroup.add(floe);
    }

    // 孤高冷白远塔剪影
    const towerSilMat = makeNorthMat(0x526470, 0.9);
    const towerColdMat = makeNorthMat(0xdbf0ff, 0.92, true);
    const towerHaloMat = makeNorthMat(0x9ecae6, 0.34, true);

    const northTower = new THREE.Group();
    northTower.position.set(22, 0, -268);
    const cliff = new THREE.Mesh(new THREE.CylinderGeometry(11, 18, 14, 9), towerSilMat);
    cliff.position.y = 6;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.6, 30, 12), towerSilMat);
    shaft.position.y = 26;
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(1.3, 14, 10), towerColdMat);
    lantern.position.y = 41.5;
    const halo = new THREE.Mesh(new THREE.SphereGeometry(4.4, 14, 10), towerHaloMat);
    halo.position.y = 41.5;
    const spire = new THREE.Mesh(new THREE.ConeGeometry(2.1, 4.2, 10), towerSilMat);
    spire.position.y = 44.5;
    northTower.add(cliff, shaft, lantern, halo, spire);
    this.northGroup.add(northTower);

    this.propsRoot.add(this.northGroup);
  }
}
