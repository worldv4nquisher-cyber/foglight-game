import * as THREE from 'three';
import type { Game } from '@/core/Game';
import { Ambience, type AmbienceCtx } from '@/levels/ambience';
import { t } from '@/content/text';
import { ATMOSPHERE_PRESETS } from '@/config/atmosphere';
import { gameplay } from '@/config/gameplay';
import { disposeObject3D } from '@/core/dispose';
import { createPlayer, type PlayerRig } from '@/entities/createPlayer';
import { EntityManager } from '@/entities/EntityManager';
import { Footsteps } from '@/systems/audio/footsteps';
import { CharacterNearFade, nearFadeAlpha } from '@/render/nearFade';
import { OcclusionCutaway } from '@/render/occlusionCutaway';
import { BaseScene } from '@/scenes/BaseScene';
import { CameraFollowSystem } from '@/systems/CameraFollowSystem';
import { PhysicsSystem } from '@/systems/PhysicsSystem';
import { bindChapterMusic } from '@/systems/audio/music';
import { EndingMusic } from '@/systems/audio/endingMusic';
import { CH3_ENDING_T } from '@/content/cutscenes/ch3Ending';
import { SkyDome, SKY_CLOUDS_KEY } from '@/world/SkyDome';
import { v } from '@/levels/ch2/geometry';
import { buildChapelIsland, TOWER_BASE_STAIRS } from './chapel';
import { BRIDGE_TO, STAGES, TOWER_CENTER, VIEWS, type Point } from './layout';
import type { Ch3Travel } from './NaveScene';
import {
  BASE_MIRROR_POS,
  BELL_WINCH_POS,
  IGNITION_LEVER_POS,
  MIRROR_STEPS,
  NORTH_MIRROR_POS,
  S2_RETURN_POS,
  SOUTH_MIRROR_POS,
  TOWER_SAFE,
  WELL_SLUICE_POS,
  type BellTowerPuzzles,
} from './bellTower';
import { BELL_TOWER_ART_ENTRIES, BellTowerArt } from './bellTowerArt';
import { Ch3Ending } from './ending';

type Mechanism = 'baseMirror' | 'southMirror' | 'northMirror';

const CAMERAS: Record<Mechanism, readonly [eye: Point, target: Point]> = {
  baseMirror: [[3.6, 13.6, -87.4], [0.4, 12.2, -91.8]],
  southMirror: [[3.8, 21.4, -87.1], [-1.5, 22.8, -95.2]],
  northMirror: [[-3.8, 25.4, -96.8], [0.0, 26.8, -92.0]],
};

const ENTRY_HINT_SECONDS = 5;

const HINTS: Record<BellTowerPuzzles['hintStep'], string> = {
  sluice: '进塔后找底层西侧的潮汐闸，开启闸门，让海水浮起配重箱。',
  flooding: '潮汐闸已打开，稍等水位升高，配重浮箱就会脱离淤泥。',
  base: '转动底层引光镜，把东窗的冷光引入塔井。',
  south: '沿楼梯上到南廊，调整导光镜，把光送往北廊。',
  north: '继续上到北廊，转动导光镜，把冷光送向灯室。',
  winch: '去上层南廊拉动绞绳，敲响主雾钟，让钟口回正。',
  toll: '稍等主雾钟回正、塔顶浓雾散去，冷光就能穿过灯室。',
  ignition: '沿楼梯上到顶层灯室，拉下点火拉杆。',
  lit: '沉钟灯塔主灯已点亮。',
};

export class BellTowerScene extends BaseScene {
  readonly name: string;
  override savePoint: { chapterId: string; sceneId: string; chapterComplete?: boolean } | null;
  override usePostFX = true;
  override atmosphere = {
    ...ATMOSPHERE_PRESETS['overcast-after-rain'],
    rain: { ...ATMOSPHERE_PRESETS['overcast-after-rain'].rain, enabled: false },
  };

  private readonly physics = new PhysicsSystem();
  private readonly entities = new EntityManager(this.scene);
  private readonly follow: CameraFollowSystem;
  private rig!: PlayerRig;
  private readonly sky = new SkyDome(220);
  private readonly shot;
  private soundscape?: Ambience;
  private readonly cam = new THREE.PerspectiveCamera(55, 1, 0.1, 400);

  private art!: BellTowerArt;
  private cutaway: OcclusionCutaway | null = null;
  private nearFade!: CharacterNearFade;
  private readonly seenHints = new Set<string>();
  private entryHintRemaining = 0;
  private ending!: Ch3Ending;
  private ready = false;
  private leaving = false;
  private alive = true;
  private mechanism: Mechanism | null = null;
  private axisEdge: -1 | 0 | 1 = 0;
  private popContext: (() => void) | null = null;

  constructor(
    game: Game,
    view: string | null,
    private readonly puzzles: BellTowerPuzzles,
    private readonly travel: Ch3Travel,
    sceneName = 'ch3-bell-tower',
    savePoint: { chapterId: string; sceneId: string; chapterComplete?: boolean } | null = { chapterId: 'ch3', sceneId: 'ch3-s3', chapterComplete: false },
  ) {
    super(game);
    this.name = sceneName;
    this.savePoint = view ? null : savePoint;
    this.shot = view ? VIEWS.s3[view] : undefined;

    const spawn = v(BRIDGE_TO);
    this.follow = new CameraFollowSystem(this.camera, game.input, {
      physics: this.physics,
      events: game.events,
    });
    const heading = v(STAGES.s3.look).sub(spawn);
    this.follow.yaw = Math.atan2(-heading.x, -heading.z);
    this.follow.pitch = Math.atan2(heading.y - 1.35, Math.hypot(heading.x, heading.z));
    const { x, baseY, z } = TOWER_CENTER;
    const chamber = new THREE.Box3(new THREE.Vector3(x - 5.3, baseY, z - 5.3), new THREE.Vector3(x + 5.3, baseY + 20, z + 5.3));
    this.follow.indoorVolumes = [chamber];
    this.follow.lowerPivotInTightSpace = true;
    this.follow.targetFramingWeight = (point) => chamber.containsPoint(point) ? 1 : 0;
    this.cleanups.push(() => this.follow.dispose());
  }

  private get listener(): AmbienceCtx {
    return { indoor: true, pos: this.rig.body.position, water: this.puzzles.wellWaterLevel };
  }

  override async enter(): Promise<void> {
    const music = new EndingMusic(this.game.audio, null, (key) => this.game.assets.loadAudio(key), () => this.alive, {
      key: 'mus-ending-ch3', fadeOut: CH3_ENDING_T.fadeOut,
    });
    if (!this.shot) this.cleanups.push(bindChapterMusic(this.game, 'ch3-s3', music));
    await this.game.assets.loadEntries(BELL_TOWER_ART_ENTRIES);

    const a = this.atmosphere;
    this.scene.background = new THREE.Color(a.fogColor);
    this.scene.fog = new THREE.FogExp2(a.fogColor, a.fogDensity * 0.8);
    this.scene.add(new THREE.HemisphereLight(0xb8ccd8, 0x5c686e, a.hemiIntensity * 1.2));
    const sun = new THREE.DirectionalLight(a.sunColor, a.sunIntensity);
    sun.position.set(...a.sunDirection);
    this.scene.add(sun);
    const fill = new THREE.DirectionalLight(0xcfe0ea, 0.9);
    fill.position.set(18, 28, -54);
    this.scene.add(fill);

    // Playable S3 geometry + dynamic counterweight/mirrors/bell/lantern art
    this.scene.add(buildChapelIsland(this.physics, false, false, true));
    this.follow.headOccluders = this.physics.colliders.filter((collider) => collider.cameraOnly && collider.name === TOWER_BASE_STAIRS);
    this.art = new BellTowerArt(this.game.assets, this.puzzles);
    this.scene.add(this.art.root);

    if (this.game.assets.has(SKY_CLOUDS_KEY)) {
      this.sky.setClouds(this.game.assets.getTexture(SKY_CLOUDS_KEY));
    }
    this.sky.applyAtmosphere(a);
    this.scene.add(this.sky);

    const spawn = v(BRIDGE_TO).add(new THREE.Vector3(0, 0.1, 0));
    this.rig = createPlayer(this.game, this.physics, spawn, () => this.follow.moveYaw);
    this.nearFade = new CharacterNearFade(this.rig.visual);
    this.follow.target = this.rig.entity.object3D;
    this.rig.entity.add(new Footsteps(this.game, this.rig, 'ch3-s3', (p) => ({
      room: this.follow.indoorVolumes.some((v) => v.containsPoint(p)) && p.y < TOWER_CENTER.baseY + 20
        ? (p.y < TOWER_CENTER.baseY + 8 ? 'tower' : 'short') : undefined,
    })));
    this.entities.add(this.rig.entity);
    if (this.shot) this.rig.visual.visible = false;

    this.physics.killY = -1.4;
    this.physics.onFallOut = () => {
      void this.rig.controller.teleportTo(v(TOWER_SAFE));
      this.game.ui.hud.toast(t('ch1.common.tide_return'));
    };

    if (!this.shot) this.soundscape = Ambience.forScene(this.game, 'ch3-s3');
    const AMBIENT = this.soundscape?.initialMix(this.listener) ?? [];
    if (!this.shot) {
      for (const [key, volume] of AMBIENT) {
        this.soundscape?.startLoop(key, volume);
      }
    }

    this.ending = new Ch3Ending({
      music,
      game: this.game,
      soundscape: this.soundscape,
      scene: this.scene,
      cameraFollow: this.follow,
      alive: () => this.alive,
      onComplete: () => {
        if (this.savePoint) return this.game.flow.completeChapter3();
        this.game.ui.fade.set(0);
        this.rig.controller.locked = false;
        this.game.ui.hud.show();
        return Promise.resolve();
      },
    });
    this.alive = true;

    this.game.ui.hud.show();
    this.game.ui.hud.setLocation(`沉钟屿 · ${STAGES.s3.title}`);
    this.follow.snap();
    this.positionCamera(0);
    this.ready = true;
  }

  private playSfx(key: string, volume = 0.7): void {
    this.soundscape?.play(key, volume);
  }

  private showHint(atEntry = false): void {
    const step = this.puzzles.hintStep;
    if (this.savePoint && !this.seenHints.has(step)) {
      this.seenHints.add(step);
      this.game.save.addHintUsed();
      this.game.save.flush();
    }
    const { hud } = this.game.ui;
    if (atEntry) {
      this.entryHintRemaining = ENTRY_HINT_SECONDS;
      hud.setSecondaryPrompt(HINTS[step]);
    } else {
      this.clearEntryHint();
      hud.toast(HINTS[step]);
    }
  }

  private clearEntryHint(): void {
    this.entryHintRemaining = 0;
    this.game.ui.hud.setSecondaryPrompt(null);
  }

  private enterMechanism(id: Mechanism): void {
    this.clearEntryHint();
    const [eye, target] = CAMERAS[id];
    this.mechanism = id;
    this.cam.position.copy(v(eye));
    this.cam.lookAt(v(target));
    this.follow.enterPuzzleView(this.cam, { fov: 55, freeLook: false });
    this.rig.controller.locked = true;
    this.rig.controller.halt();
    const moveX = this.game.input.getAxis('moveX');
    this.axisEdge = moveX < -0.5 ? -1 : moveX > 0.5 ? 1 : 0;
    this.popContext = this.game.input.pushContext('puzzle');
    this.game.ui.hud.setPrompt(null);
  }

  private exitMechanism(): void {
    if (!this.mechanism) return;
    this.mechanism = null;
    this.axisEdge = 0;
    this.follow.exitPuzzleView();
    this.rig.controller.locked = false;
    this.popContext?.();
    this.popContext = null;
    this.game.ui.hud.setPrompt(null);
  }

  private stepMirrorDirection(): -1 | 0 | 1 {
    if (this.game.input.consumePressed('partPrev')) return -1;
    if (this.game.input.consumePressed('partNext')) return 1;
    const moveX = this.game.input.getAxis('moveX');
    const edge: -1 | 0 | 1 = moveX < -0.5 ? -1 : moveX > 0.5 ? 1 : 0;
    const fired = edge !== 0 && edge !== this.axisEdge ? edge : 0;
    this.axisEdge = edge;
    return fired;
  }

  private updateMechanism(): void {
    if (this.game.input.consumePressed('exitPuzzle')) {
      this.exitMechanism();
      return;
    }

    const dir = this.stepMirrorDirection();
    if (dir !== 0) {
      if (this.mechanism === 'baseMirror') {
        this.puzzles.stepBaseMirror(dir);
        this.playSfx('sfx-mirror-click', 0.65);
        if (this.puzzles.baseMirrorAligned) {
          this.playSfx('sfx-beam-connect', 0.6);
          this.game.ui.hud.toast(
            this.puzzles.counterweightFree
              ? '底层引光镜已对准，冷光直入塔井。'
              : '底层引光镜已对准光井，还需先开启潮汐闸松开配重浮箱。',
          );
        }
      } else if (this.mechanism === 'southMirror') {
        this.puzzles.stepSouthMirror(dir);
        this.playSfx('sfx-mirror-click', 0.65);
        if (this.puzzles.southMirrorAligned) {
          this.playSfx('sfx-beam-connect', 0.6);
          this.game.ui.hud.toast(
            this.puzzles.baseBeamActive
              ? '南廊导光镜已对准北廊镜面。'
              : '南廊导光镜已对准，等底层光束升上塔井即可接通。',
          );
        }
      } else if (this.mechanism === 'northMirror') {
        this.puzzles.stepNorthMirror(dir);
        this.playSfx('sfx-mirror-click', 0.65);
        if (this.puzzles.northMirrorAligned) {
          this.playSfx('sfx-beam-connect', 0.6);
          this.game.ui.hud.toast(
            this.puzzles.bellPlumbed
              ? '北廊导光镜已接通顶层灯室点火口！'
              : '北廊导光镜已对准塔顶，还差拉响主雾钟让巨钟回正、震散塔顶浓雾。',
          );
        }
      }
    }

    if (this.game.input.consumePressed('resetPuzzle')) {
      if (this.mechanism === 'baseMirror') this.puzzles.resetBaseMirror();
      else if (this.mechanism === 'southMirror') this.puzzles.resetSouthMirror();
      else if (this.mechanism === 'northMirror') this.puzzles.resetNorthMirror();
      this.playSfx('sfx-mirror-click', 0.45);
    }

    if (this.mechanism === 'baseMirror') {
      const status = this.puzzles.baseMirrorAligned
        ? '已对准塔井'
        : `刻度 ${this.puzzles.baseMirrorStep + 1} / ${MIRROR_STEPS}`;
      this.game.ui.hud.setPrompt(`底层引光镜（${status}）\u3000A / D 或 Q / E 转动\u3000R 重置\u3000Tab / 右键 退出`);
    } else if (this.mechanism === 'southMirror') {
      const status = this.puzzles.southMirrorAligned
        ? '已对准北廊镜'
        : `刻度 ${this.puzzles.southMirrorStep + 1} / ${MIRROR_STEPS}`;
      this.game.ui.hud.setPrompt(`南廊导光镜（${status}）\u3000A / D 或 Q / E 转动\u3000R 重置\u3000Tab / 右键 退出`);
    } else if (this.mechanism === 'northMirror') {
      const status = this.puzzles.northMirrorAligned
        ? '已对准灯室'
        : `刻度 ${this.puzzles.northMirrorStep + 1} / ${MIRROR_STEPS}`;
      this.game.ui.hud.setPrompt(`北廊导光镜（${status}）\u3000A / D 或 Q / E 转动\u3000R 重置\u3000Tab / 右键 退出`);
    }
  }

  private near(pos: Point, radius = 2.4, maxDy = 2.2): boolean {
    const p = this.rig.body.position;
    if (Math.abs(p.y - pos[1]) > maxDy) return false;
    return Math.hypot(p.x - pos[0], p.z - pos[2]) < radius;
  }

  private updateInteractables(): void {
    const nearSluice = this.near(WELL_SLUICE_POS, 2.3);
    const nearBaseMirror = this.near(BASE_MIRROR_POS, 2.3);
    const nearSouthMirror = this.near(SOUTH_MIRROR_POS, 2.3);
    const nearNorthMirror = this.near(NORTH_MIRROR_POS, 2.3);
    const nearWinch = this.near(BELL_WINCH_POS, 2.4);
    const nearLever = this.near(IGNITION_LEVER_POS, 2.2, 0.6) && this.rig.body.position.x < 3.3;
    const nearReturn = this.near(S2_RETURN_POS, 2.2);
    if (this.game.input.consumePressed('hint')) this.showHint(nearReturn);

    let prompt: string | null = null;
    if (nearSluice) {
      prompt = this.puzzles.wellFlooded ? 'E　关闭底层潮汐闸' : 'E　开启底层潮汐闸（浮起配重箱）';
    } else if (nearBaseMirror) {
      prompt = 'E　调整底层引光镜';
    } else if (nearSouthMirror) {
      prompt = 'E　调整南廊导光镜';
    } else if (nearNorthMirror) {
      prompt = 'E　调整北廊导光镜';
    } else if (nearWinch) {
      prompt = this.puzzles.bellRung ? 'E　再敲主雾钟' : 'E　拉动绞绳敲响主雾钟';
    } else if (nearLever) {
      if (this.puzzles.lampLit) {
        prompt = '沉钟灯塔主灯已点亮';
      } else if (this.puzzles.ignitionReady) {
        prompt = 'E　拉下点火拉杆，点亮灯塔';
      } else {
        prompt = 'E　查看点火拉杆';
      }
    } else if (nearReturn) {
      prompt = `E\u3000返回${STAGES.s2.title}`;
    }

    this.game.ui.hud.setPrompt(prompt);
    if (!this.game.input.consumePressed('interact')) return;

    if (nearSluice) {
      const flooded = this.puzzles.toggleWellSluice();
      this.playSfx(flooded ? 'sfx-tide-rise' : 'sfx-tide-fall', 0.72);
      this.game.ui.hud.toast(
        flooded
          ? '海水涌入塔井，配重浮箱正在脱离淤泥……'
          : '井水退回低潮，配重浮箱重新落底。',
      );
    } else if (nearBaseMirror) {
      this.enterMechanism('baseMirror');
    } else if (nearSouthMirror) {
      this.enterMechanism('southMirror');
    } else if (nearNorthMirror) {
      this.enterMechanism('northMirror');
    } else if (nearWinch) {
      const res = this.puzzles.pullBellWinch();
      if (res === 'jammed') {
        this.playSfx('sfx-ignite-fail', 0.6);
        this.game.ui.hud.toast('底层配重浮箱还卡在淤泥里，绞绳纹丝不动。');
      } else if (res === 'rung') {
        this.playSfx('sfx-tide-bell-clapper', 0.75);
        this.playSfx('sfx-tide-bell-ring', 0.9);
        this.game.ui.hud.toast(
          this.puzzles.northBeamActive
            ? '主雾钟长鸣震散塔顶浓雾，巨钟回正，冷光贯入顶层灯室！'
            : '主雾钟长鸣震散塔顶浓雾，巨钟已回正归位。',
        );
      }
    } else if (nearLever) {
      const res = this.puzzles.pullIgnitionLever();
      if (res === 'not_ready') {
        this.playSfx('sfx-ignite-fail', 0.65);
        if (!this.puzzles.counterweightFree) {
          this.game.ui.hud.toast('点火口还是暗的——底层潮汐配重尚未松开。');
        } else if (!this.puzzles.baseMirrorAligned) {
          this.game.ui.hud.toast('点火口还是暗的——底层引光镜尚未对准塔井。');
        } else if (!this.puzzles.southMirrorAligned || !this.puzzles.northMirrorAligned) {
          this.game.ui.hud.toast('点火口还是暗的——中层巨钟室的导光镜尚未全部对准。');
        } else {
          this.game.ui.hud.toast('主雾钟仍歪斜挡着光井，去南侧廊道拉响主雾钟。');
        }
      } else if (res === 'ignited') {
        this.playSfx('sfx-ignite-lever', 0.85);
        this.playSfx('sfx-ignite', 0.95);
        this.rig.controller.locked = true;
        this.rig.controller.halt();
        this.game.ui.hud.toast('暖光涌满透镜——沉钟灯塔点亮了。');
        this.ending.start();
      }
    } else if (nearReturn) {
      this.leaving = true;
      this.travel('s2');
    }
  }

  override fixedUpdate(dt: number): void {
    if (!this.ready || this.shot || this.leaving) return;

    if (this.entryHintRemaining > 0) {
      this.entryHintRemaining -= dt;
      if (this.entryHintRemaining <= 0) this.clearEntryHint();
    }
    const events = this.puzzles.fixedUpdate(dt);
    const p = this.puzzles;
    this.soundscape?.update(dt, { ...this.listener, cinematic: this.ending.active }, {
      'sfx-beam-hum-loop': p.baseBeamActive && !p.ignitionReady && !p.lampLit ? 0.31 : 0,
      'sfx-ignite-ready-loop': p.ignitionReady && !p.lampLit ? 0.53 : 0,
      'sfx-lens-rotate-loop': this.ending.lensRotating ? 0.28 : 0,
    });
    if (events.counterweightJustFreed) {
      this.playSfx('sfx-beam-connect', 0.55);
      this.game.ui.hud.toast(
        this.puzzles.baseMirrorAligned
          ? '配重浮箱已浮起，底层冷光直上塔井！'
          : '配重浮箱已浮起，中层主雾钟的绞绳松开了。',
      );
    }
    if (events.ignitionJustReady) {
      this.playSfx('sfx-ignite-ready-pulse', 0.72);
      this.game.ui.hud.toast('顶层灯室点火口泛起冷白微光，可以上灯室点灯了。');
    }

    if (this.ending.active) {
      this.entities.fixedUpdate(dt);
      this.physics.step(dt);
      this.rig.body.afterPhysics();
      return;
    }

    if (this.mechanism) {
      if (this.game.input.consumePressed('hint')) this.showHint();
      this.updateMechanism();
    } else {
      this.updateInteractables();
      this.entities.fixedUpdate(dt);
      this.physics.step(dt);
      this.rig.body.afterPhysics();
    }
  }

  override update(dt: number, alpha: number): void {
    if (!this.ready) return;
    this.art.sync(this.puzzles, dt, this.mechanism);
    if (!this.ending.active && this.puzzles.lampLit && this.scene.fog instanceof THREE.FogExp2) {
      const targetDensity = this.atmosphere.fogDensity * (0.8 - this.puzzles.lampProgress * 0.24);
      this.scene.fog.density = targetDensity;
    }
    this.entities.update(dt, alpha);
    if (!this.shot) this.ending.update(dt);
    this.positionCamera(dt);
  }

  override exit(): void {
    this.alive = false;
    this.ending?.dispose();
    this.exitMechanism();
    this.cutaway?.reset();
    this.nearFade?.set(1);
    this.soundscape?.stop(0.35);
    this.clearEntryHint();
    this.game.ui.hud.setPrompt(null);
    this.game.ui.hud.hide();
    if (!this.leaving && !this.ending?.endedBy) this.game.ui.fade.set(0);
    for (const root of this.entities.clear()) disposeObject3D(root, { keep: this.game.assets.sharedResources() });
    this.art?.dispose();
    this.physics.clear();
    const loaded = new Set(this.game.assets.loadedGroups);
    for (const e of BELL_TOWER_ART_ENTRIES) {
      if (e.group !== 'common' && !loaded.has(e.group)) this.game.assets.unload(e.key);
    }
  }

  private positionCamera(dt: number): void {
    if (!this.shot) {
      this.follow.update(dt);
      const exploring = this.follow.modeName === 'explore' && !this.follow.eyeActive;
      const player = this.rig.entity.object3D.position;
      this.cutaway ??= new OcclusionCutaway(this.scene);
      this.cutaway.update(dt, this.camera, player, exploring && !this.ending.active);
      this.nearFade.set(exploring && !this.follow.blending && !this.ending.active ? nearFadeAlpha(this.follow.headDistance, gameplay.camera.nearFade) : 1);
      return;
    }
    this.camera.position.copy(v(this.shot[0]));
    this.camera.lookAt(v(this.shot[1]));
    this.camera.fov = 56;
    this.camera.updateProjectionMatrix();
  }
}
