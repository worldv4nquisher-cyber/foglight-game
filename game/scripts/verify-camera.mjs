// v0.1-003 第三人称相机校验（纯逻辑，无 DOM）：距离 / 滚轮 / 俯仰范围、遮挡前拉与 0.25 s 恢复、室内 ≤ 2 m、
// FOV（观察 30° / 小跑 58°）、机关机位 0.6 s 进出、观察点对准度、演出 5 s + 0.8 s 交还、建立镜头 3 s。
// 运行：node --import ./scripts/register-ts-paths.mjs scripts/verify-camera.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { gameplay } from '@/config/gameplay';
import { gameConfig } from '@/config/gameConfig';
import { EventBus } from '@/core/EventBus';
import { InputManager } from '@/systems/input/InputManager';
import { PhysicsSystem, CharacterBody } from '@/systems/PhysicsSystem';
import { CameraFollowSystem, CameraTrack, collectIndoorVolumes, cameraHeightCeiling, expandHeightCaps } from '@/systems/CameraFollowSystem';
import { s2CameraHeightCaps, slopeY } from '@/levels/s2/layout';
import { buildS2Greybox } from '@/levels/s2/greybox';
import { buildS1Greybox } from '@/levels/s1/greybox';
import { S1, pierPoint } from '@/levels/s1/layout';
import { S1_ROCKS } from '@/levels/s1/rocks';
import { ViewpointTarget, viewAlignment } from '@/entities/components/ViewpointTarget';
import { createPlayer } from '@/entities/createPlayer';
import { buildTestCourse } from '@/world/testCourse';
import { CharacterNearFade, nearFadeAlpha } from '@/render/nearFade';
import { OcclusionCutaway } from '@/render/occlusionCutaway';
import { buildVillage, lighthouseBoomFloor, TOWER_SHELL } from '@/levels/ch2/village';
import { LighthouseArt } from '@/levels/ch2/lighthouseArt';
import { CableCar } from '@/levels/ch2/lighthousePuzzles';
import { buildChapelIsland, CLOISTER_PIERS, TOWER_BASE_STAIRS } from '@/levels/ch3/chapel';
import { cloisterCameraWeight, STAGES as CH3_STAGES, TOWER_CENTER } from '@/levels/ch3/layout';
import { addNaveColliders, NavePuzzles } from '@/levels/ch3/nave';
import { BellTowerArt } from '@/levels/ch3/bellTowerArt';
import { BASE_MIRROR_POS, BellTowerPuzzles, MIRROR_BODY_HEIGHT, MIRROR_BODY_RADIUS, MIRROR_STEPS } from '@/levels/ch3/bellTower';

const cfg = gameplay.camera;
const DEG = Math.PI / 180;
const DT = 1 / 60;
const denseCameraSweep = process.argv.includes('--dense');
const results = [];
async function test(name, fn) {
  try {
    const note = await fn();
    results.push([name, null, note]);
  } catch (e) {
    results.push([name, e]);
  }
}
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg ?? ''} 期望 ${b}±${eps}，实际 ${a}`);

function idleCameraJitter(follow, camera) {
  const start = camera.position.clone();
  const previous = start.clone();
  let maximum = 0;
  for (let i = 0; i < 120; i++) {
    const { shoulder, lift, currentDistance, pivotY, baseEyeY, fovWiden } = follow;
    const settled = follow.fov.settled && !follow.recover && !follow.blending;
    follow.update(DT);
    maximum = Math.max(maximum, start.distanceTo(camera.position), previous.distanceTo(camera.position));
    // With no input, static geometry and no active tween, an unchanged follow state is a fixed point.
    if (settled && !follow.recover && follow.fov.settled && shoulder === follow.shoulder &&
      lift === follow.lift && currentDistance === follow.currentDistance && pivotY === follow.pivotY &&
      baseEyeY === follow.baseEyeY && fovWiden === follow.fovWiden && previous.equals(camera.position)) break;
    previous.copy(camera.position);
  }
  return maximum;
}

function setup(opts = {}) {
  let t = 0;
  const events = new EventBus();
  const input = new InputManager(events, () => t);
  const course = buildTestCourse(new THREE.MeshBasicMaterial());
  const physics = new PhysicsSystem();
  physics.addFromModel(course.root);
  const camera = new THREE.PerspectiveCamera(cfg.fov, 16 / 9, 0.1, 500);
  const state = { running: false };
  const cam = new CameraFollowSystem(camera, input, { physics, events, isRunning: () => state.running, ...opts });
  cam.indoorVolumes = collectIndoorVolumes(course.root);
  const target = new THREE.Object3D();
  cam.target = target;
  cam.yaw = 0;
  cam.pitch = -0.3;
  const frame = (dt = DT) => {
    t += dt;
    input.beginFrame();
    cam.update(dt);
    input.endFrame();
  };
  const run = (seconds, each) => {
    const n = Math.round(seconds / DT);
    for (let i = 0; i < n; i++) {
      frame();
      each?.(i + 1);
    }
  };
  /** 相机球（略小于碰撞半径）是否和场景重叠 */
  const inside = () => physics.sphereCast(camera.position, new THREE.Vector3(0, 1, 0), cfg.collisionRadius * 0.75, 0.01) === 0;
  return { events, input, course, physics, camera, cam, target, frame, run, state, inside };
}
const OPEN = new THREE.Vector3(15, 0, 0);

await test('默认距离 4.0 m、跟随点头部 1.35 m + 肩后偏右 0.4 m、FOV 55°', () => {
  const e = setup();
  e.target.position.copy(OPEN);
  e.run(0.5);
  near(e.cam.currentDistance, 4, 1e-3, '距离');
  const pivot = new THREE.Vector3(OPEN.x + 0.4, cfg.pivotHeight, OPEN.z);
  near(e.camera.position.distanceTo(pivot), 4, 1e-3, '相机到跟随点');
  near(e.camera.fov, 55, 1e-6, 'FOV');
  // 镜头朝前方向 = 跟随点方向
  const dir = pivot.clone().sub(e.camera.position).normalize();
  assert.ok(dir.dot(e.camera.getWorldDirection(new THREE.Vector3())) > 0.9999);
});

await test('滚轮 2.5–6.0，俯仰 -35° 到 +55°', () => {
  const e = setup();
  e.target.position.copy(OPEN);
  e.frame();
  for (let i = 0; i < 20; i++) {
    e.input.addWheel(100);
    e.frame();
  }
  assert.equal(e.cam.distance, 6);
  for (let i = 0; i < 20; i++) {
    e.input.addWheel(-100);
    e.frame();
  }
  assert.equal(e.cam.distance, 2.5);
  e.input.addWheel(300);
  e.frame();
  assert.equal(e.cam.distance, 4);
  e.input.addLook(0, 100000);
  e.frame();
  near(e.cam.pitch, -35 * DEG, 1e-9, '俯视极限');
  e.input.addLook(0, -100000);
  e.frame();
  near(e.cam.pitch, 55 * DEG, 1e-9, '仰视极限');
});

await test('贴墙：立即前拉、相机不进墙；离开后 0.25 s 平滑恢复', () => {
  const e = setup();
  e.cam.yaw = Math.PI; // 面朝 +Z，相机在 -Z 一侧（长墙后面）
  e.cam.pitch = -0.1;
  e.target.position.set(-4, 0, -9);
  e.run(0.5);
  near(e.cam.currentDistance, 4, 1e-3, '空旷处');
  e.target.position.set(-4, 0, -13.2);
  e.frame();
  assert.ok(e.cam.currentDistance < 1, `同一帧前拉，实际 ${e.cam.currentDistance}`);
  assert.ok(e.camera.position.z > -13.8 + cfg.collisionRadius - 0.02, `相机在墙前，z=${e.camera.position.z}`);
  assert.ok(!e.inside(), '相机不与墙重叠');
  e.run(0.3);
  const pulled = e.cam.currentDistance;
  e.target.position.set(-4, 0, -9);
  const samples = [];
  e.run(0.4, () => samples.push(e.cam.currentDistance));
  const k = samples.findIndex((d) => d >= 4 - 1e-6);
  const tDone = (k + 1) * DT;
  assert.ok(tDone > 0.2 && tDone <= 0.25 + DT + 1e-9, `恢复用时 ${tDone.toFixed(3)} s`);
  const mid = samples[Math.round(0.125 / DT) - 1];
  assert.ok(mid > pulled + 0.3 && mid < 3.7, `中途是平滑过渡，0.125 s 时 ${mid}`);
  for (let i = 1; i < samples.length; i++) assert.ok(samples[i] >= samples[i - 1] - 1e-9, '恢复单调');
});

await test('室内（-indoor 触发体）最大距离 2.0 m；穿窄门时相机不进墙', () => {
  const e = setup();
  const room = e.course.anchors.room;
  e.cam.yaw = Math.PI; // 从门外朝屋里走（+Z）
  e.cam.pitch = -0.25;
  e.target.position.copy(room.outside);
  e.run(0.5);
  assert.equal(e.cam.indoor, false);
  near(e.cam.currentDistance, 4, 1e-3, '门外');
  let worst = 0;
  for (let z = room.outside.z; z <= room.inside.z; z += 1.6 * DT) {
    e.target.position.set(room.inside.x, 0, z);
    e.frame();
    assert.ok(!e.inside(), `z=${z.toFixed(2)} 相机进墙 ${e.camera.position.toArray().map((v) => v.toFixed(2))}`);
    if (e.cam.indoor) worst = Math.max(worst, e.cam.currentDistance);
  }
  e.run(0.5);
  assert.equal(e.cam.indoor, true);
  assert.ok(e.cam.currentDistance <= cfg.indoorMaxDistance + 1e-9, `室内距离 ${e.cam.currentDistance}`);
  assert.ok(worst <= cfg.indoorMaxDistance + 1e-9, `室内最大 ${worst}`);
  // 室内滚轮拉远也不超过 2
  e.input.addWheel(300);
  e.run(0.5);
  assert.ok(e.cam.currentDistance <= cfg.indoorMaxDistance + 1e-9);
});

await test('观察模式：按住右键 FOV 0.3 s 到 30°、灵敏度 ×0.5、发 camera:observe；松开回 55°；小跑 58°', () => {
  const e = setup();
  e.target.position.copy(OPEN);
  const got = [];
  e.events.on('camera:observe', (p) => got.push(p));
  e.run(0.2);
  e.input.setRaw('kbm', 'Mouse2', true);
  e.run(0.15);
  assert.ok(e.camera.fov < 55 && e.camera.fov > 30, `过渡中 ${e.camera.fov}`);
  e.run(0.16);
  near(e.camera.fov, 30, 1e-6, '观察 FOV');
  assert.equal(e.input.lookScale, 0.5);
  assert.equal(got[0]?.active, true);
  assert.ok(got[0].focusDistance > 0);
  e.input.setRaw('kbm', 'Mouse2', false);
  e.run(0.31);
  near(e.camera.fov, 55, 1e-6, '松开');
  assert.equal(e.input.lookScale, 1);
  assert.equal(got.at(-1)?.active, false);
  e.state.running = true;
  e.run(0.31);
  near(e.camera.fov, 58, 1e-6, '小跑');
});

await test('固定观察眼位（裁定 16）：按住右键 → 过渡到眼位、FOV 固定、朝 enterYaw，眼位不随角色动；鼠标照转；松开平滑回第三人称、朝向恢复', () => {
  const e = setup();
  e.target.position.copy(OPEN);
  const eyePos = new THREE.Vector3(15.5, 4.35, 1);
  let allow = true;
  e.cam.observeEye = () => (allow ? { position: eyePos, fov: 30, enterYaw: -1.2, enterPitch: -0.24 } : null);
  e.cam.yaw = 0.4;
  e.cam.pitch = -0.3;
  e.run(0.2);
  const third = e.camera.position.clone();
  e.input.setRaw('kbm', 'Mouse2', true);
  let maxStep = 0;
  let prev = e.camera.position.clone();
  e.run(cfg.observeEyeBlendTime * 0.5, () => {
    maxStep = Math.max(maxStep, e.camera.position.distanceTo(prev));
    prev.copy(e.camera.position);
  });
  assert.ok(e.cam.eyeActive && e.cam.observing, '过渡中仍算观察');
  assert.ok(e.camera.position.distanceTo(eyePos) > 0.05 && e.camera.position.distanceTo(third) > 0.05, '过渡中在两者之间');
  e.run(cfg.observeEyeBlendTime * 0.6, () => {
    maxStep = Math.max(maxStep, e.camera.position.distanceTo(prev));
    prev.copy(e.camera.position);
  });
  assert.ok(maxStep < third.distanceTo(eyePos) * 0.2, `过渡每帧位移 ${maxStep.toFixed(3)} 应平滑`);
  near(e.camera.position.distanceTo(eyePos), 0, 1e-6, '到眼位');
  near(e.camera.fov, 30, 1e-6, '眼位 FOV');
  near(e.cam.yaw, -1.2, 1e-9, '进入朝向 yaw');
  near(e.cam.pitch, -0.24, 1e-9, '进入朝向 pitch');
  e.target.position.x += 0.3;
  e.run(0.1);
  near(e.camera.position.distanceTo(eyePos), 0, 1e-6, '角色动了眼位不变');
  e.cam.yaw = -1.0;
  e.run(DT);
  const f = e.camera.getWorldDirection(new THREE.Vector3());
  near(Math.atan2(-f.x, -f.z), -1.0, 1e-6, '眼位里照常转视线');
  e.input.setRaw('kbm', 'Mouse2', false);
  e.run(DT);
  assert.ok(!e.cam.eyeActive && !e.cam.observing);
  near(e.cam.yaw, 0.4, 1e-9, '松开 yaw 恢复');
  near(e.cam.pitch, -0.3, 1e-9, '松开 pitch 恢复');
  assert.ok(e.camera.position.distanceTo(eyePos) < 0.2, '松开第一帧不跳');
  e.run(cfg.observeEyeBlendTime + 0.35);
  assert.ok(e.camera.position.distanceTo(eyePos) > 2, '回到第三人称');
  near(e.camera.fov, 55, 1e-6, '回 55°');
  // 不在观察点（返回 null）= 普通第三人称观察
  allow = false;
  e.input.setRaw('kbm', 'Mouse2', true);
  e.run(0.4);
  assert.ok(e.cam.observing && !e.cam.eyeActive && e.camera.position.distanceTo(eyePos) > 2);
  near(e.camera.fov, 30, 1e-6);
  // 眼位中进机关：眼位直接退出
  allow = true;
  e.input.setRaw('kbm', 'Mouse2', false);
  e.run(0.5);
  e.input.setRaw('kbm', 'Mouse2', true);
  e.run(0.6);
  assert.ok(e.cam.eyeActive);
  const node = new THREE.Object3D();
  node.position.set(14, 1.5, 3);
  e.cam.enterPuzzleView(node);
  assert.ok(!e.cam.eyeActive && !e.cam.observing);
  e.input.setRaw('kbm', 'Mouse2', false);
});

await test('自动回正：设置开启时静止 8 s 后以 4°/s 漂向推荐构图；关闭时不动', () => {
  for (const on of [false, true]) {
    const e = setup({ autoRecenter: () => on });
    e.target.position.copy(OPEN);
    e.cam.recommended = { yaw: 1, pitch: -0.3 };
    e.run(7.9);
    assert.equal(e.cam.yaw, 0);
    e.run(1.1);
    if (on) near(e.cam.yaw, (cfg.autoRecenterSpeedDeg * DEG) * 1.0, 0.01, '1 s 漂移');
    else assert.equal(e.cam.yaw, 0);
  }
});

await test('机关机位：0.6 s 过渡到 -cam 节点、±20° 小范围转动；退出 0.6 s 回到进入前朝向', () => {
  const e = setup();
  const mech = e.course.anchors.mechanism;
  e.target.position.copy(mech.stand);
  e.cam.yaw = 0.4;
  e.cam.pitch = -0.2;
  e.run(0.5);
  const before = { pos: e.camera.position.clone(), quat: e.camera.quaternion.clone() };
  const pop = e.input.pushContext('puzzle');
  e.cam.enterPuzzleView(mech.cam);
  e.run(0.3);
  assert.ok(e.cam.blending, '0.3 s 时还在过渡');
  e.run(0.3);
  const nodePos = mech.cam.getWorldPosition(new THREE.Vector3());
  near(e.camera.position.distanceTo(nodePos), 0, 1e-4, '到达机位');
  const fwd = e.camera.getWorldDirection(new THREE.Vector3());
  const want = mech.center.clone().sub(nodePos).normalize();
  assert.ok(fwd.dot(want) > 0.9999, '看向机关');
  e.input.addLook(100000, 0);
  e.frame();
  near(e.cam.puzzleOffsetDeg.yaw, -20, 1e-6, '小范围转动上限');
  assert.equal(e.cam.yaw, 0.4, '机关里不改探索朝向');
  pop();
  e.cam.exitPuzzleView();
  e.run(0.3);
  assert.ok(e.cam.blending);
  e.run(0.31);
  assert.equal(e.cam.modeName, 'explore');
  assert.ok(!e.cam.blending);
  near(e.camera.position.distanceTo(before.pos), 0, 1e-3, '回到进入前位置');
  assert.ok(e.camera.quaternion.angleTo(before.quat) < 1e-3, '回到进入前朝向');
});

await test('观察点对准度：≤6° 为 1、12° 内逐渐清晰、区域外 0', () => {
  assert.equal(viewAlignment(0), 1);
  assert.equal(viewAlignment(6), 1);
  near(viewAlignment(9), 0.5, 1e-9);
  assert.equal(viewAlignment(12), 0);
  assert.equal(viewAlignment(30), 0);
  const pos = new THREE.Vector3(0, 1.5, 0);
  const forward = new THREE.Vector3(0, 0, -1);
  const player = new THREE.Vector3(0, 0, 0);
  const vp = new ViewpointTarget({ center: new THREE.Vector3(), radius: 0.8, target: new THREE.Vector3(0, 1.5, -10), view: () => ({ position: pos, forward }), player: () => player });
  assert.equal(vp.evaluate(), 1);
  forward.set(Math.sin(9 * DEG), 0, -Math.cos(9 * DEG));
  near(vp.evaluate(), 0.5, 1e-6);
  forward.set(0, 0, -1);
  player.set(2, 0, 0);
  assert.equal(vp.evaluate(), 0);
  assert.equal(vp.inRegion, false);
});

function testTrack(seconds) {
  const keys = [0, 1, 2, 3, 4, 5].map((i) => ({
    time: (i / 5) * seconds,
    position: new THREE.Vector3(Math.sin(i) * 6, 3, Math.cos(i) * 6),
    lookAt: new THREE.Vector3(0, 1, 0),
  }));
  return new CameraTrack({ keys, duration: seconds, ease: false });
}

await test('演出 5 s：角色不能动、按轨道走；结束 0.8 s 交还，朝向保持演出前', async () => {
  const e = setup();
  e.target.position.copy(OPEN);
  e.cam.yaw = 0.7;
  e.run(0.5);
  const before = e.camera.quaternion.clone();
  let done = false;
  const track = testTrack(5);
  const p = e.cam.playCutscene(track).then(() => (done = true));
  e.input.setRaw('kbm', 'KeyW', true);
  e.run(2.5);
  assert.equal(e.input.context, 'cutscene');
  assert.deepEqual(e.input.getMove(), { x: 0, y: 0 }, '演出中不能移动');
  e.input.addLook(500, 300);
  const s = track.sample(2.5, { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), fov: 0 });
  near(e.camera.position.distanceTo(s.position), 0, 1e-3, '按轨道');
  e.input.setRaw('kbm', 'KeyW', false);
  e.run(2.5);
  assert.equal(e.input.context, 'explore', '5 s 后交还输入');
  assert.ok(e.cam.blending, '交还过渡中');
  e.run(0.4);
  assert.ok(e.cam.blending);
  e.run(0.41);
  await p;
  assert.ok(done, '交还完成时 resolve');
  assert.equal(e.cam.yaw, 0.7, 'yaw 保持');
  assert.ok(e.camera.quaternion.angleTo(before) < 1e-6, '朝向与演出前一致');
});

await test('演出可按住空格 1 s 跳过', () => {
  const e = setup();
  e.target.position.copy(OPEN);
  e.frame();
  void e.cam.playCutscene(testTrack(5));
  e.input.setRaw('kbm', 'Space', true);
  e.run(1.1);
  e.input.setRaw('kbm', 'Space', false);
  assert.equal(e.input.context, 'explore');
  assert.equal(e.cam.modeName, 'explore');
});

await test('v0.1-013 裁定：画质检测第 1 轮没测完就跳过开场演出 → 接 3 s 不可跳过的 S1 建立镜头，最后一帧最多再等 5 s 不变', () => {
  const e = setup();
  e.target.position.copy(OPEN);
  e.frame();
  let ready = false;
  const hold = () => ready;
  const shot = (name, skippable, x) =>
    new CameraTrack({ name, skippable, duration: cfg.establishingTime, ease: false, holdUntil: hold, keys: [0, 1].map((i) => ({ time: i * cfg.establishingTime, position: new THREE.Vector3(x + i, 3, 6), lookAt: new THREE.Vector3(0, 1, 0) })) });
  const KEYS5 = [0, 1].map((i) => ({ time: i * 5, position: new THREE.Vector3(i, 3, 6), lookAt: new THREE.Vector3(0, 1, 0) }));
  const opening = new CameraTrack({ name: 'opening', duration: 5, holdUntil: hold, keys: KEYS5, onSkip: () => (ready ? null : shot('s1-establishing-hold', false, 20)) });
  assert.equal(shot('x', false, 0).skippable, false);
  assert.equal(testTrack(1).skippable, true, 'skippable 默认开');
  void e.cam.playEstablishing(opening);
  // 按住空格 1 s 跳过开场
  e.input.setRaw('kbm', 'Space', true);
  e.run(1.1);
  assert.equal(e.cam.cutsceneName, 's1-establishing-hold', '跳过后应接 3 s 建立镜头');
  // 继续按住空格（再触发一次跳过）也不能跳
  e.input.setRaw('kbm', 'Space', false);
  e.frame();
  e.input.setRaw('kbm', 'Space', true);
  e.run(1.2);
  e.input.setRaw('kbm', 'Space', false);
  assert.equal(e.cam.cutsceneName, 's1-establishing-hold', '3 s 镜头不可跳过');
  assert.equal(e.input.context, 'cutscene');
  e.run(cfg.establishingTime - 1.2 - DT * 2 + 0.3);
  near(e.camera.position.x, 21, 1e-3, '3 s 播完停在最后一帧');
  // 最后一帧最多再等 5 s（maxHold 默认 5）
  e.run(4.5);
  assert.equal(e.input.context, 'cutscene', '检测没完成时在最后一帧等');
  e.run(0.6);
  assert.equal(e.cam.modeName === 'cutscene', false, '超过 5 s 交还');
  // 第 1 轮已测完时跳过 = 照常跳到最后一帧并交还
  const e2 = setup();
  e2.target.position.copy(OPEN);
  e2.frame();
  ready = true;
  void e2.cam.playEstablishing(new CameraTrack({ name: 'opening', duration: 5, holdUntil: hold, keys: KEYS5, onSkip: () => (ready ? null : shot('s1-establishing-hold', false, 20)) }));
  e2.input.setRaw('kbm', 'Space', true);
  e2.run(1.1);
  e2.input.setRaw('kbm', 'Space', false);
  assert.equal(e2.input.context, 'explore', '检测已完成：跳过直接交还');
});

await test('建立镜头 3 s：期间不能移动，结束交还控制', () => {
  const e = setup();
  e.target.position.copy(OPEN);
  void e.cam.playEstablishing(testTrack(cfg.establishingTime));
  e.run(1.5);
  assert.equal(e.input.context, 'cutscene');
  e.run(1.5 + DT);
  assert.equal(e.input.context, 'explore');
});

await test('建立镜头 holdUntil：轨道播完停在最后一帧等条件（画质检测第一轮），条件满足 / 超时才交还', () => {
  const e = setup();
  e.target.position.copy(OPEN);
  let ready = false;
  const keys = testTrack(cfg.establishingTime);
  const track = new CameraTrack({ keys: [0, 1].map((i) => ({ time: i * cfg.establishingTime, position: new THREE.Vector3(i * 4, 3, 6), lookAt: new THREE.Vector3(0, 1, 0) })), duration: cfg.establishingTime, ease: false, holdUntil: () => ready, maxHold: 2 });
  void keys;
  void e.cam.playEstablishing(track);
  e.run(cfg.establishingTime + 0.5);
  assert.equal(e.input.context, 'cutscene', '条件没满足时应停在镜头里');
  near(e.camera.position.x, 4, 1e-3, '停在最后一帧');
  ready = true;
  e.run(DT * 2);
  assert.equal(e.input.context, 'explore', '条件满足后交还');
  // 超时
  const e2 = setup();
  e2.target.position.copy(OPEN);
  void e2.cam.playEstablishing(new CameraTrack({ keys: [{ time: 0, position: new THREE.Vector3(0, 3, 6), lookAt: new THREE.Vector3() }, { time: 1, position: new THREE.Vector3(1, 3, 6), lookAt: new THREE.Vector3() }], holdUntil: () => false, maxHold: 1 }));
  e2.run(1.9);
  assert.equal(e2.input.context, 'cutscene');
  e2.run(0.2);
  assert.equal(e2.input.context, 'explore', '超过 maxHold 也交还');
});

await test('换场景（dispose）时中断演出并交还输入上下文', async () => {
  const e = setup();
  e.target.position.copy(OPEN);
  let done = false;
  const p = e.cam.playCutscene(testTrack(5)).then(() => (done = true));
  e.run(1);
  assert.equal(e.input.context, 'cutscene');
  e.cam.dispose();
  await p;
  assert.ok(done);
  assert.equal(e.input.context, 'explore');
});

await test('演出轨道也可跟随 GLB 相机动画节点（AnimationMixer 驱动，读节点 fov）', () => {
  const e = setup();
  e.target.position.copy(OPEN);
  const node = new THREE.PerspectiveCamera(40);
  const clip = new THREE.AnimationClip('cam', 2, [new THREE.VectorKeyframeTrack('.position', [0, 2], [0, 2, 0, 10, 2, 0])]);
  const mixer = new THREE.AnimationMixer(node);
  mixer.clipAction(clip).play();
  void e.cam.playCutscene(new CameraTrack({ node, duration: 2 }));
  for (let i = 0; i < 60; i++) {
    mixer.update(DT);
    e.frame();
  }
  near(e.camera.position.x, 5, 0.1, '1 s 时在中点');
  near(e.camera.fov, 40, 1e-6, '节点 fov');
});

await test('裁定 19 室外限高带：带内相机 ≤ 视线 − margin、出带平滑放开（逐帧位移无跳变）', () => {
  // 视线从 (0, 4, 0) 朝 +X、每米降 0.3
  const L = Math.hypot(1, 0.3);
  const cap = (o) => ({ origin: o, dir: { x: 1 / L, y: -0.3 / L, z: 0 }, from: 1, to: 10, halfWidth: 2, margin: 0.5, fade: 1.5 });
  const caps = [cap({ x: 0, y: 4, z: 0 })];
  near(cameraHeightCeiling(caps, 5, 0), 4 - 1.5 - 0.5, 1e-9, '带内限高');
  assert.equal(cameraHeightCeiling(caps, 5, 5), Infinity);
  const cc = (x, z) => Math.min(cameraHeightCeiling(caps, x, z), 100);
  let prev = cc(5, 4);
  for (let z = 3.99; z >= 0; z -= 0.01) {
    const c = cc(5, z);
    assert.ok(prev >= 99 || c >= 99 || Math.abs(c - prev) < 0.5, `z ${z.toFixed(2)} 限高跳变 ${prev} → ${c}`);
    prev = c;
  }
  const e = setup();
  e.target.position.copy(OPEN);
  e.cam.yaw = -Math.PI / 2; // 看 +X，相机在 −X 侧
  e.cam.pitch = -0.6;
  for (let i = 0; i < 30; i++) e.frame();
  const free = e.camera.position.clone();
  // 带放在相机所在处、视线高度让限高低于当前相机
  e.cam.heightCaps = [cap({ x: free.x - 3, y: free.y - 0.2, z: free.z })];
  const ceil = cameraHeightCeiling(e.cam.heightCaps, free.x, free.z);
  assert.ok(ceil < free.y, '测试前提：限高低于自由相机');
  let last = e.camera.position.clone(), maxStep = 0;
  for (let i = 0; i < 30; i++) {
    e.frame();
    maxStep = Math.max(maxStep, e.camera.position.distanceTo(last));
    last = e.camera.position.clone();
  }
  assert.ok(e.cam.heightCapped, '距离被限高压短');
  assert.ok(e.camera.position.y <= Math.max(OPEN.y + gameplay.camera.pivotHeight + 0.5, cameraHeightCeiling(e.cam.heightCaps, e.camera.position.x, e.camera.position.z)) + 0.02, `相机 y ${e.camera.position.y} 超限高`);
  e.cam.heightCaps = [];
  maxStep = 0;
  for (let i = 0; i < 60; i++) {
    e.frame();
    maxStep = Math.max(maxStep, e.camera.position.distanceTo(last));
    last = e.camera.position.clone();
  }
  assert.ok(maxStep < 0.5, `放开时单帧位移 ${maxStep}`);
  near(e.camera.position.distanceTo(free), 0, 0.05, '放开后回到原机位');
});

await test('BUG-019 西窗外限高带：走入 / 侧入 / 退出相机位置逐帧连续（60 Hz：进带单帧 ≤ 0.25 m、全程 ≤ 0.6 m），任何一帧不高过真实限高', () => {
  // 与 S2 同一函数、同一视线（QA batch12 cam19 复算用的白石视线：眼 (0.95, 4.35, 1) → 字组中心）；不挂物理（只看限高），玩家贴坡面
  const eye = { x: 0.95, y: 4.35, z: 1 };
  const tgt = { x: eye.x + 0.9543876579245467 * 20, y: eye.y - 0.2985702570605802 * 20, z: 1 };
  const caps = s2CameraHeightCaps(eye, tgt);
  const c = caps[0];
  const hl = Math.hypot(c.dir.x, c.dir.z);
  const P = (s, lat) => ({ x: c.origin.x + (c.dir.x / hl) * s - (c.dir.z / hl) * lat, z: c.origin.z + (c.dir.z / hl) * s + (c.dir.x / hl) * lat });
  // 单帧上限：进带 0.25 m（过渡区限速 8 m/s = 0.134 m/帧 + 跑步 0.053 m/帧 + 余量）；退出走 0.25 s smoothstep 恢复、每帧再限 recoverMaxSpeed（21 m/s = 0.35 m/帧），全程上限 0.6 m
  const ENTER_MAX = 0.25, ANY_MAX = 0.6;
  const yawPlusX = Math.PI / 2; // 相机在玩家 +x 侧（朝房子看）
  const paths = [
    ['沿视线走向房子 s 13→2', [13, 0], [2, 0], yawPlusX, true],
    ['沿视线离开 s 2→13', [2, 0], [13, 0], yawPlusX, false],
    ['横穿入带 lat 6→0（s 5.5，相机在 +x 侧）', [5.5, 6], [5.5, 0], yawPlusX, true],
    ['横穿入带 lat 6→0（s 5.5，相机在身后 +z 侧）', [5.5, 6], [5.5, 0], 0, true],
    ['横穿入带 lat −6→0（s 8，相机在身后 −z 侧）', [8, -6], [8, 0], Math.PI, true],
    ['横穿出带 lat 0→6（s 5.5）', [5.5, 0], [5.5, 6], yawPlusX, false],
    ['斜入 s 12 lat 5 → s 4 lat 0', [12, 5], [4, 0], yawPlusX, true],
  ];
  const lines = [];
  for (const speed of [gameplay.player?.walkSpeed ?? 1.6, 3.2]) {
    for (const [name, a, b, yaw, entering] of paths) {
      const e = setup({ physics: undefined });
      e.cam.heightCaps = caps;
      e.cam.yaw = yaw;
      e.cam.pitch = gameplay.camera.minPitchDeg * (Math.PI / 180); // 俯仰压到最低（相机最高）
      e.cam.distance = gameplay.camera.maxDistance;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.ceil(len / (speed * DT));
      const put = (k) => {
        const t = Math.min(k / n, 1);
        const p = P(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
        e.target.position.set(p.x, slopeY(p.x), p.z);
      };
      put(0);
      for (let i = 0; i < 30; i++) e.frame();
      let last = e.camera.position.clone(), maxStep = 0, maxAt = 0, capped = 0, over = 0;
      for (let k = 1; k <= n + 30; k++) {
        put(k);
        e.frame();
        const st = e.camera.position.distanceTo(last);
        if (st > maxStep) [maxStep, maxAt] = [st, k];
        last = e.camera.position.clone();
        if (e.cam.heightCapped) capped++;
        const floorY = e.target.position.y + gameplay.camera.pivotHeight + 0.5;
        const ceil = Math.max(floorY, cameraHeightCeiling(caps, e.camera.position.x, e.camera.position.z));
        over = Math.max(over, e.camera.position.y - ceil);
      }
      lines.push(`${name} @${speed} m/s：单帧最大 ${maxStep.toFixed(3)} m（第 ${maxAt} 帧），限高帧 ${capped}`);
      assert.ok(capped > 0 || !entering, `${name}：测试前提——路径要进带（限高帧 0）`);
      assert.ok(over <= 0.02, `${name} @${speed}：相机高过真实限高 ${over.toFixed(3)} m`);
      assert.ok(maxStep <= (entering ? ENTER_MAX : ANY_MAX), `${name} @${speed}：单帧位移 ${maxStep.toFixed(3)} m 超上限`);
    }
  }
  // 外扩带限高处处 ≤ 原带（过渡区只会更早收，不会放高）
  const lead = expandHeightCaps(caps, gameplay.camera.heightCapLeadPad);
  for (let x = -2; x <= 26; x += 0.25) for (let z = -8; z <= 10; z += 0.25) assert.ok(cameraHeightCeiling(lead, x, z) <= cameraHeightCeiling(caps, x, z) + 1e-9, `外扩带在 (${x}, ${z}) 比原带高`);
  return lines.join('\n   ');
});

await test('BUG-019 batch13 真实路径：S2 白盒碰撞 + 角色胶囊 + 相机碰撞 + 限高带，8 路径 × 8 yaw × 俯仰 −15/−30/−40 × 走 / 跑 × 60 / 30 Hz：非物理前拉单帧 ≤ 0.6 m（按帧率换算）、不来回弹、不高过真实限高', () => {
  // 复现制作人 batch13 的 384 组（qa t13-cam19b/c）：这里跟随目标是真的 CharacterBody（半径 / 身高同玩家、贴坡、撞墙），相机挂同一个 PhysicsSystem
  const gb = buildS2Greybox();
  const ph = new PhysicsSystem();
  for (const m of gb.colliders) ph.addMesh(m);
  for (const m of gb.walls) ph.addMesh(m, { kind: 'wall' });
  const indoor = collectIndoorVolumes(gb.root);
  const eye = { x: 0.95, y: 4.35, z: 1 };
  const caps = s2CameraHeightCaps(eye, { x: eye.x + 0.9543876579245467 * 20, y: eye.y - 0.2985702570605802 * 20, z: 1 });
  const c = caps[0], hl = Math.hypot(c.dir.x, c.dir.z);
  const P = (s, lat) => [c.origin.x + (c.dir.x / hl) * s - (c.dir.z / hl) * lat, c.origin.z + (c.dir.z / hl) * s + (c.dir.x / hl) * lat];
  const paths = [
    ['沿视线出 s 3→14', [3, 0], [14, 0]], ['沿视线入 s 14→3', [14, 0], [3, 0]],
    ['横入 +lat 6→0 @s5.5', [5.5, 6], [5.5, 0]], ['横出 lat 0→+6 @s5.5', [5.5, 0], [5.5, 6]],
    ['横入 −lat 6→0 @s8', [8, -6], [8, 0]], ['横出 lat 0→−6 @s8', [8, 0], [8, -6]],
    ['斜入 s12 lat5 → s4', [12, 5], [4, 0]], ['斜出 s4 → s12 lat5', [4, 0], [12, 5]],
  ];
  const run = (path, yawDeg, pitchDeg, speed, dt) => {
    let t = 0;
    const events = new EventBus();
    const input = new InputManager(events, () => t);
    const camera = new THREE.PerspectiveCamera(cfg.fov, 16 / 9, 0.1, 500);
    const cam = new CameraFollowSystem(camera, input, { physics: ph, events });
    cam.indoorVolumes = indoor;
    cam.heightCaps = caps;
    cam.yaw = yawDeg * DEG;
    cam.pitch = pitchDeg * DEG;
    cam.distance = cfg.maxDistance;
    const target = new THREE.Object3D();
    cam.target = target;
    const body = new CharacterBody();
    ph.addBody(body);
    const a = P(...path[1]), b = P(...path[2]);
    body.teleport(new THREE.Vector3(a[0], slopeY(a[0]) + 0.05, a[1]));
    const frame = () => {
      t += dt;
      ph.step(dt);
      target.position.copy(body.position);
      input.beginFrame();
      cam.update(dt);
      input.endFrame();
    };
    for (let i = 0; i < Math.round(0.7 / dt); i++) frame();
    const rows = [];
    let last = camera.position.clone(), lastD = cam.currentDistance, moving = true, after = 0;
    for (let k = 1; k < 2400 && after < 1 / dt; k++) {
      if (moving) {
        const v = new THREE.Vector3(b[0] - body.position.x, 0, b[1] - body.position.z);
        if (v.length() < 0.1) moving = false;
        else v.normalize().multiplyScalar(speed);
        if (!moving) v.set(0, 0, 0);
        body.velocity.x = v.x;
        body.velocity.z = v.z;
      } else after++;
      frame();
      const d = cam.currentDistance;
      const ceil = Math.max(body.position.y + cfg.pivotHeight + 0.5, cameraHeightCeiling(caps, camera.position.x, camera.position.z));
      // 纯物理遮挡的立即前拉（没压限高、距离正好落到本帧目标）是普通碰撞相机行为，不算（制作人 batch13 同口径）
      const phys = d < lastD - 1e-3 && !cam.heightCapped && Math.abs(d - cam.targetDistance) < 1e-3;
      rows.push({ k, st: camera.position.distanceTo(last), dd: d - lastD, phys, capped: cam.heightCapped, over: camera.position.y - ceil });
      last = camera.position.clone();
      lastD = d;
    }
    ph.removeBody(body);
    return rows;
  };
  /** 来回弹：一段（非物理）外推 ≥ 0.3 m 后 1 s 内紧跟一段（非物理）内收 ≥ 0.3 m */
  const bounces = (rows, dt) => {
    const runs = [];
    for (const r of rows) {
      if (Math.abs(r.dd) < 1e-4) continue;
      const sg = Math.sign(r.dd), cur = runs[runs.length - 1];
      if (cur && cur.sg === sg && r.k - cur.end <= 2) {
        cur.amt += Math.abs(r.dd);
        cur.end = r.k;
        cur.phys ||= r.phys;
      } else runs.push({ sg, amt: Math.abs(r.dd), start: r.k, end: r.k, phys: r.phys });
    }
    let n = 0;
    for (let i = 1; i < runs.length; i++) {
      const p = runs[i - 1], q = runs[i];
      if (p.sg > 0 && q.sg < 0 && p.amt >= 0.3 && q.amt >= 0.3 && !q.phys && (q.start - p.end) * dt <= 1) n++;
    }
    return n;
  };
  const lines = [];
  const watch = new Map([
    ['沿视线出 s 3→14|270|-15', '制作人 1：yaw 270 −15 外走（原 2.63 m）'],
    ['沿视线出 s 3→14|315|-15', '制作人 2：yaw 315 −15 外走（原 1.89 / 1.48 回弹）'],
    ['横出 lat 0→−6 @s8|90|-30', '制作人 3：横出 yaw 90 −30（原 0.90）'],
    ['横出 lat 0→−6 @s8|90|-40', '制作人 3：横出 yaw 90 −40（原 0.85）'],
    ['沿视线出 s 3→14|180|-40', '制作人 3：沿视线出 yaw 180 −40（原 0.70）'],
  ]);
  for (const hz of [60, 30]) {
    const dt = 1 / hz, limit = 0.6 * (60 / hz);
    let worst = 0, worstAt = '', overMax = -Infinity, nBounce = 0, groups = 0, capGroups = 0;
    const bad = [];
    for (const path of paths) for (let yaw = 0; yaw < 360; yaw += 45) for (const pitch of [-15, -30, -40]) for (const speed of [gameplay.player.walkSpeed, gameplay.player.runSpeed]) {
      const rows = run(path, yaw, pitch, speed, dt);
      groups++;
      if (rows.some((r) => r.capped)) capGroups++;
      let m = 0;
      for (const r of rows) if (!r.phys && r.st > m) m = r.st;
      const bn = bounces(rows, dt);
      const over = Math.max(...rows.map((r) => r.over));
      overMax = Math.max(overMax, over);
      nBounce += bn;
      if (m > worst) [worst, worstAt] = [m, `${path[0]} yaw ${yaw} ${pitch}° ${speed} m/s`];
      if (m > limit || bn || over > 0.02) bad.push(`${path[0]} yaw ${yaw} ${pitch}° ${speed} m/s：单帧 ${m.toFixed(3)} m、回弹 ${bn}、高过限高 ${over.toFixed(3)} m`);
      const w = watch.get(`${path[0]}|${yaw}|${pitch}`);
      if (w && hz === 60 && speed === gameplay.player.walkSpeed) lines.push(`${w} → ${m.toFixed(3)} m/帧、回弹 ${bn}`);
    }
    assert.ok(capGroups >= 100, `${hz} Hz：测试前提——碰到限高的组太少（${capGroups}）`);
    assert.ok(!bad.length, `${hz} Hz 超限 ${bad.length} 组（上限 ${limit.toFixed(2)} m/帧）：\n     ${bad.slice(0, 8).join('\n     ')}`);
    lines.push(`${hz} Hz ${groups} 组（碰限高 ${capGroups}）：非物理前拉单帧最大 ${worst.toFixed(3)} m（${worstAt}；上限 ${limit.toFixed(2)}），回弹 ${nBounce}，高过真实限高最多 ${overMax.toFixed(3)} m`);
  }
  return lines.join('\n   ');
});

await test('018 打磨 S1 新碰撞（码头桩 38 根 + 前景礁石 9 块）的相机碰撞：甲板上走码头主动线与去掉新碰撞时逐帧一致；码头下 / 礁石旁 24 个朝向相机不进碰撞体、视线不穿桩 / 礁石、被挡时前拉', () => {
  const gb = buildS1Greybox();
  const isNew = (m) => /^s1-(pier-pile|fg-rock)-/.test(m.name);
  const mkPh = (withNew) => {
    const ph = new PhysicsSystem();
    for (const m of gb.colliders) if (withNew || !isNew(m)) ph.addMesh(m);
    for (const m of gb.walls) {
      const c = ph.addMesh(m, { kind: 'wall' });
      if (m.userData.walkableWhen === 'low') c.enabled = false;
    }
    return ph;
  };
  const phNew = mkPh(true), phOld = mkPh(false);
  const mkCam = (ph, yaw, pitch) => {
    let t = 0;
    const events = new EventBus();
    const input = new InputManager(events, () => t);
    const camera = new THREE.PerspectiveCamera(cfg.fov, 16 / 9, 0.1, 500);
    const cam = new CameraFollowSystem(camera, input, { physics: ph, events });
    cam.yaw = yaw;
    cam.pitch = pitch;
    const target = new THREE.Object3D();
    cam.target = target;
    const frame = () => {
      t += DT;
      input.beginFrame();
      cam.update(DT);
      input.endFrame();
    };
    return { cam, camera, target, frame };
  };
  // 1) 甲板：出生点 → 陆端，8 个朝向 × 俯仰 −17° / +10°，新旧两套碰撞逐帧相机位置一致（桩顶截在甲板底，礁石离码头远）
  let maxDiff = 0;
  for (let k = 0; k < 8; k++) {
    for (const pitch of [-0.3, 0.17]) {
      const A = mkCam(phNew, (k * Math.PI) / 4, pitch), B = mkCam(phOld, (k * Math.PI) / 4, pitch);
      const p0 = new THREE.Vector3(...S1.spawnStart), p1 = new THREE.Vector3(S1.pier.landEnd[0], S1.pier.deckY, S1.pier.landEnd[1]);
      const n = Math.round(p0.distanceTo(p1) / 1.6 / DT);
      for (let i = 0; i <= n; i++) {
        A.target.position.lerpVectors(p0, p1, i / n);
        B.target.position.copy(A.target.position);
        A.frame();
        B.frame();
        maxDiff = Math.max(maxDiff, A.camera.position.distanceTo(B.camera.position));
      }
    }
  }
  assert.ok(maxDiff < 1e-6, `甲板上加了新碰撞后相机变了 ${maxDiff.toFixed(4)} m`);
  // 2) 码头下（退潮，中线局部 x 0 / z 5.6，头高 1.45 < 甲板底 1.9）和大礁盘 #155 北侧：24 个朝向，俯仰 0
  const boxes = gb.colliders.filter(isNew).map((m) => {
    m.updateMatrixWorld(true);
    return m;
  });
  const ray = new THREE.Raycaster();
  const spots = [
    ['码头下', pierPoint(5.6, 0, S1.sandY)],
    ['大礁盘 #155 北', new THREE.Vector3(S1_ROCKS[155].translation[0], S1.sandY, S1_ROCKS[155].translation[2] + 2.6)],
  ];
  const notes = [];
  for (const [name, at] of spots) {
    let pulled = 0, minD = Infinity;
    for (let k = 0; k < 24; k++) {
      const e = mkCam(phNew, (k * Math.PI) / 12, 0);
      e.target.position.copy(at);
      for (let i = 0; i < 40; i++) e.frame();
      // 相机球不和场景重叠
      const hit0 = phNew.sphereCast(e.camera.position, new THREE.Vector3(0, 1, 0), cfg.collisionRadius * 0.75, 0.01);
      assert.ok(hit0 !== 0, `${name} yaw ${k * 15}°：相机在碰撞体里 ${e.camera.position.toArray().map((v) => v.toFixed(2))}`);
      // 跟随点 → 相机这段不穿新碰撞
      // 支点 = CameraFollowSystem 本帧实际支点（BUG-028 起可能换左肩 / 抬高）
      const pivot = e.cam.pivotPoint.clone();
      const d = e.camera.position.clone().sub(pivot);
      const len = d.length();
      ray.set(pivot, d.normalize());
      ray.far = len;
      const hits = ray.intersectObjects(boxes, false);
      assert.ok(!hits.length, `${name} yaw ${k * 15}°：视线穿过 ${hits[0]?.object.name}`);
      if (e.cam.currentDistance < cfg.distance - 0.05) pulled++;
      minD = Math.min(minD, e.cam.currentDistance);
    }
    assert.ok(pulled > 0, `${name}：24 个朝向没有一个被挡（新碰撞没进相机碰撞？）`);
    notes.push(`${name} ${pulled}/24 个朝向前拉（最近 ${minD.toFixed(2)} m）`);
  }
  return `甲板上新旧碰撞相机差 ${maxDiff.toExponential(1)} m；${notes.join('；')}`;
});

await test('BUG-028 #157 南沿窄缝（z ≈ −8.6，x 7.5–12.5）：朝东走 / 跑 / 站 / 从缝外走进 / 原地慢转，相机离头 ≥ 0.6 m（修前 0.05 m）、不进碰撞体；换肩平滑（非碰撞前拉单帧 ≤ 0.08 m）；朝西 / 朝南仍 4 m 右肩', () => {
  const gb = buildS1Greybox();
  const ph = new PhysicsSystem();
  for (const m of gb.colliders) ph.addMesh(m);
  for (const m of gb.walls) {
    const c = ph.addMesh(m, { kind: 'wall' });
    if (m.userData.walkableWhen === 'low') c.enabled = false;
  }
  const z0 = S1.deepWater.polygon.find(([x]) => x === 12.5)[1];
  const E = -Math.PI / 2;
  const runs = [
    // [名, 起点 x, 离深水边界, vx, yaw（'spin' = −150°→−30° 慢转）, 俯仰, 秒]
    ['朝东走 0.35', 7.5, 0.35, 1.6, E, -0.3, 4.5],
    ['朝东走 0.6 俯', 7.5, 0.6, 1.6, E, -0.6, 4.5],
    ['朝东走 平视', 7.5, 0.4, 1.6, E, 0, 4.5],
    ['朝东跑', 7.5, 0.4, 3.2, E, -0.3, 2.3],
    ['从缝外进缝', 4, 0.4, 1.6, E, -0.3, 6.5],
    ['朝东站', 10.5, 0.4, 0, E, -0.3, 2],
    ['原地慢转', 10.5, 0.4, 0, 'spin', -0.3, 4],
    ['朝西走', 14.3, 0.4, -1.6, Math.PI / 2, -0.3, 4.5],
    ['朝南站', 10.5, 0.4, 0, Math.PI, -0.3, 2],
  ];
  const notes = [];
  let worst = Infinity;
  for (const [name, x0, dz, vx, yaw, pitch, sec] of runs) {
    let t = 0;
    const events = new EventBus();
    const input = new InputManager(events, () => t);
    const camera = new THREE.PerspectiveCamera(cfg.fov, 16 / 9, 0.1, 500);
    const cam = new CameraFollowSystem(camera, input, { physics: ph, events });
    const spin = yaw === 'spin';
    const target = new THREE.Object3D();
    cam.target = target;
    cam.pitch = pitch;
    const b = new CharacterBody();
    ph.addBody(b);
    b.teleport(new THREE.Vector3(x0, 0.2, z0 + dz));
    for (let i = 0; i < 20; i++) ph.step(DT);
    const n = Math.round(sec / DT);
    let minD = Infinity, maxSmooth = 0, sideLo = Infinity, sideHi = -Infinity;
    const prev = { side: 0, lift: 0 };
    for (let i = 0; i < n; i++) {
      cam.yaw = spin ? ((-150 + (120 * i) / n) * Math.PI) / 180 : yaw; // QA 探针每步强制 yaw
      b.velocity.x = vx;
      b.velocity.z = 0;
      ph.step(DT);
      target.position.copy(b.position);
      t += DT;
      input.beginFrame();
      cam.update(DT);
      input.endFrame();
      const head = b.position.clone();
      head.y += cfg.pivotHeight;
      minD = Math.min(minD, camera.position.distanceTo(head));
      assert.ok(ph.sphereCast(camera.position, new THREE.Vector3(0, 1, 0), cfg.collisionRadius * 0.75, 0.01) !== 0, `${name} 第 ${i} 帧相机进碰撞体`);
      // 换肩 / 抬高是平滑量（碰撞前拉照旧立即生效，不算）：偏移、抬高单帧变化
      if (i > 0) maxSmooth = Math.max(maxSmooth, Math.abs(cam.shoulder - prev.side), Math.abs(cam.lift - prev.lift));
      prev.side = cam.shoulder;
      prev.lift = cam.lift;
      sideLo = Math.min(sideLo, cam.side);
      sideHi = Math.max(sideHi, cam.side);
    }
    ph.removeBody(b);
    worst = Math.min(worst, minD);
    assert.ok(minD >= 0.6, `${name}：相机离头最近 ${minD.toFixed(3)} m`);
    assert.ok(maxSmooth <= 0.08, `${name}：偏移 / 抬高单帧变化 ${maxSmooth.toFixed(3)} m（跳变）`);
    if (/朝西|朝南/.test(name)) {
      assert.ok(minD > 3.9 && sideLo > 0.39, `${name}：开阔方向应是 4 m 右肩（${minD.toFixed(2)} / ${sideLo.toFixed(2)}）`);
    }
    notes.push(`${name} ${minD.toFixed(2)} m（偏移 ${sideLo.toFixed(2)}…${sideHi.toFixed(2)}，平滑量单帧 ≤ ${maxSmooth.toFixed(3)}）`);
  }
  return `缝内最近 ${worst.toFixed(2)} m；${notes.join('；')}`;
});

await test('BUG-028 角色近距淡出：nearFadeAlpha 0.35 m 以内 0、0.9 m 以外 1、单调；CharacterNearFade 只动蒙皮网格（含描边壳），钢笔（普通网格、共用道具材质）/ 幽灵预写不动，a = 1 时恢复原 alphaHash / opacity', () => {
  const [n0, n1] = cfg.nearFade;
  assert.equal(nearFadeAlpha(n0, cfg.nearFade), 0);
  assert.equal(nearFadeAlpha(0.05, cfg.nearFade), 0);
  assert.equal(nearFadeAlpha(n1, cfg.nearFade), 1);
  let p = -1;
  for (let d = 0; d <= 1.2; d += 0.01) {
    const a = nearFadeAlpha(d, cfg.nearFade);
    assert.ok(a >= p - 1e-9);
    p = a;
  }
  const root = new THREE.Group();
  const geo = new THREE.BoxGeometry();
  const bone = new THREE.Bone();
  const skel = new THREE.Skeleton([bone]);
  const body = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial());
  body.add(bone);
  body.bind(skel);
  const hull = new THREE.SkinnedMesh(geo, new THREE.MeshLambertMaterial({ side: THREE.BackSide }));
  hull.userData.outlineHull = true;
  body.add(hull);
  const ghost = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial({ colorWrite: false }));
  ghost.userData.ghostPrepass = true;
  body.add(ghost);
  const penMat = new THREE.MeshStandardMaterial();
  const pen = new THREE.Mesh(geo, penMat);
  bone.add(pen);
  const hair = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.8 });
  const hairMesh = new THREE.SkinnedMesh(geo, [hair, body.material]);
  root.add(body, hairMesh);
  const f = new CharacterNearFade(root);
  f.set(0.5);
  assert.equal(f.touched, 3, '身体 / 壳 / 头发');
  assert.ok(body.material.alphaHash && hull.material.alphaHash && hair.alphaHash);
  assert.equal(body.material.opacity, 0.5);
  assert.ok(Math.abs(hair.opacity - 0.4) < 1e-9);
  assert.ok(!penMat.alphaHash && penMat.opacity === 1, '钢笔不动');
  assert.ok(!ghost.material.alphaHash, '幽灵预写不动');
  f.set(0.2);
  assert.ok(Math.abs(hair.opacity - 0.16) < 1e-9, '按原值乘，不累乘');
  f.set(1);
  assert.equal(f.touched, 0);
  assert.ok(!body.material.alphaHash && !hull.material.alphaHash && !hair.alphaHash);
  assert.equal(body.material.opacity, 1);
  assert.ok(Math.abs(hair.opacity - 0.8) < 1e-9);
  return `淡出 ${n0}–${n1} m · 3 个材质 alphaHash · 钢笔 / 幽灵预写不动 · 恢复原值`;
});

function cloisterYawOffset(camera, follow) {
  const direction = camera.getWorldDirection(new THREE.Vector3());
  const delta = Math.atan2(-direction.x, -direction.z) - follow.moveYaw;
  return Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))) / DEG;
}

await test('礁柱灯塔：坡道入口仰视转镜与直走，塔基不遮住汐、镜头不跳', () => {
  const physics = new PhysicsSystem();
  const document = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => ({
    fillRect() {}, strokeRect() {}, fillText() {},
  }) }) };
  let art;
  try {
    art = new LighthouseArt(physics);
  } finally {
    globalThis.document = document;
  }
  const village = buildVillage(physics, false, false, true);
  art.cutaway.attach(village.getObjectByName(TOWER_SHELL), true);
  const root = new THREE.Group().add(village, art.root);
  root.updateMatrixWorld(true);
  const camera = new THREE.PerspectiveCamera(cfg.fov, 1.52, 0.1, 500);
  const input = new InputManager(new EventBus());
  const follow = new CameraFollowSystem(camera, input, { physics });
  follow.boomFloor = lighthouseBoomFloor;
  follow.targetFramingWeight = (point) => LighthouseArt.inTower(point) ? 1 : 0;
  const target = new THREE.Object3D();
  follow.target = target;
  const cutaway = new OcclusionCutaway(root);
  cutaway.update(0, camera, target.position, true);
  const meshes = [];
  const uniforms = new Map();
  const threshold = new THREE.Vector3(-4, 15, 33);
  root.traverse((mesh) => {
    if (!mesh.isMesh || !mesh.visible || mesh.material.transparent) return;
    if (new THREE.Box3().setFromObject(mesh).distanceToPoint(threshold) > 5) return;
    meshes.push(mesh);
    if (!uniforms.has(mesh.material)) {
      const shader = { uniforms: {}, fragmentShader: '#include <clipping_planes_fragment>' };
      mesh.material.onBeforeCompile(shader);
      uniforms.set(mesh.material, shader.uniforms);
    }
  });
  const ray = new THREE.Raycaster();
  const point = new THREE.Vector3(), projected = new THREE.Vector3(), direction = new THREE.Vector3();
  const view = new THREE.Vector3(), normal = new THREE.Vector3();
  const world = new THREE.Matrix4(), instance = new THREE.Matrix4(), normalMatrix = new THREE.Matrix3();
  const visible = (width, height) => {
    point.copy(target.position).y += height;
    point.x += width;
    projected.copy(point).project(camera);
    if (Math.max(Math.abs(projected.x), Math.abs(projected.y), Math.abs(projected.z)) >= 1) return false;
    direction.subVectors(point, camera.position);
    ray.far = direction.length() - 0.001;
    ray.set(camera.position, direction.normalize());
    return !ray.intersectObjects(meshes, false).some((hit) => {
      view.copy(hit.point).applyMatrix4(camera.matrixWorldInverse);
      const depth = -view.z;
      if (depth < camera.near) return false;
      const u = uniforms.get(hit.object.material);
      if (hit.point.y <= target.position.y + 0.3) return true;
      const focus = u.towerFocus?.value;
      if (focus?.z > 0.15) {
        world.copy(hit.object.matrixWorld);
        if (hit.instanceId !== undefined) {
          hit.object.getMatrixAt(hit.instanceId, instance);
          world.multiply(instance);
        }
        normal.copy(hit.face.normal).applyNormalMatrix(normalMatrix.getNormalMatrix(world));
        const edge = Math.abs(normal.y) > 0.7 ? focus.z - Math.min(0.45, focus.z * 0.3) : focus.z + 0.04;
        const t = Math.max(depth / focus.z, 0.01);
        const window = u.towerWindow.value;
        if (depth < edge && Math.hypot((view.x / t - focus.x) / window.x, (view.y / t - focus.y) / window.y) <= 0.8) return false;
      }
      const cut = u.cutFocus?.value;
      if (cut?.z > 0.3 && depth < cut.z - Math.min(u.cutParams.value.z, cut.z * 0.3)) {
        const t = Math.max(depth / cut.z, 0.01);
        const { x, y } = u.cutParams.value;
        if (depth <= u.cutNearRange.value.x || Math.hypot((view.x / t - cut.x) / x, (view.y / t - cut.y) / y) <= 0.75) return false;
      }
      return true;
    });
  };
  let minimum = 15, grid = 0;
  const checkView = (label, minimumVisible = 7) => {
    art.cutaway.update(camera, target.position, true);
    cutaway.update(DT, camera, target.position, true);
    const rows = [0.14, 0.46, 0.95, 1.45, 1.65].map((height) => [-0.15, 0, 0.15]
      .filter((width) => visible(width, height)).length);
    const silhouette = rows.reduce((sum, count) => sum + count, 0);
    minimum = Math.min(minimum, silhouette);
    assert.ok(silhouette >= minimumVisible && rows[2] > 0 && rows[4] > 0,
      `坡道入口汐被塔基遮挡：${label} → ${rows}`);
    assert.ok(camera.position.y >= 14.3 - 1e-6, `坡道入口镜头低于塔基：${label} → ${camera.position.y}`);
    near(new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ').x, follow.pitch, 1e-8);
  };
  const settle = (yaw, pitch) => {
    follow.yaw = yaw * DEG;
    follow.pitch = pitch * DEG;
    follow.snap();
    for (let frame = 0; frame < 120; frame++) follow.update(DT);
  };
  for (const x of [-4.8, -4.4, -4, -3.6, -3.2]) {
    for (const z of [31.7, 32, 32.3, 32.6]) {
      target.position.set(x, 14, z);
      for (const yaw of [-130, -120, -110, -104.2, -95, -85]) {
        for (const pitch of [27.5, 30, 35]) {
          settle(yaw, pitch);
          checkView(`${x}, ${z} / ${yaw}°, ${pitch}°`);
          grid++;
        }
      }
    }
  }
  target.position.set(-3.5524, 14.218529, 32.6501);
  for (const offset of [0, -18, -12, -6, 6, 12, 18]) {
    settle(-104.2 + offset, 27.502);
    checkView(`PR #39 机位 ${offset}°`, 8);
    grid++;
  }

  const body = new CharacterBody();
  physics.addBody(body);
  let maxDelta = 0, walkFrames = 0;
  for (const [x, z, yaw, pitch, end, frames] of [
    [-4.75, 31.5, -120, 30, -3.95, 55],
    [-4.75, 31.5, -120, 35, -3.95, 55],
    [-4.75, 31.5, -110, 30, -3.95, 55],
    [-4.45, 31.349, -104.216, 27.502, -3.85, 35],
    [-2.85, 31.72, -104.216, 27.502, -2.32, 35],
  ]) {
    const start = new THREE.Vector3(x, 14, z);
    body.teleport(start);
    for (let frame = 0; frame < 60; frame++) physics.step(DT);
    target.position.copy(body.position);
    settle(yaw, pitch);
    checkView(`起步 ${yaw}°, ${pitch}°`);
    input.setRaw('kbm', 'KeyW', true);
    const last = camera.position.clone();
    for (let frame = 0; frame < frames; frame++) {
      input.beginFrame();
      body.velocity.set(-1.6 * Math.sin(follow.moveYaw), body.velocity.y, -1.6 * Math.cos(follow.moveYaw));
      physics.step(DT);
      target.position.copy(body.position);
      follow.update(DT);
      input.endFrame();
      const label = `直走 ${yaw}°, ${pitch}° / 帧 ${frame}`;
      checkView(label);
      const delta = camera.position.distanceTo(last);
      assert.ok(delta <= 0.15, `坡道入口镜头跳动：${label} → ${delta.toFixed(3)} m`);
      maxDelta = Math.max(maxDelta, delta);
      last.copy(camera.position);
      near(follow.yaw, yaw * DEG, 1e-8);
      walkFrames++;
    }
    input.setRaw('kbm', 'KeyW', false);
    assert.ok(body.position.x >= end, `直走未越过塔基碰撞边缘：${body.position.toArray()}`);
  }

  const cable = new CableCar();
  cable.released = true;
  assert.ok(cable.board('cliff'));
  cable.step(7);
  assert.equal(cable.side, 'stack');
  assert.equal(cable.moving, false);
  target.position.fromArray(cable.landing);
  settle(173.105, 25);
  const cappedBoom = follow.currentDistance;
  assert.ok(cappedBoom < cfg.minDistance, '缆车出口的眼位限制应短于滚轮最小距离');
  const scroll = (delta) => {
    input.addWheel(delta);
    for (let frame = 0; frame < 120; frame++) {
      input.beginFrame();
      follow.update(DT);
      input.endFrame();
    }
  };
  scroll(-300);
  near(follow.distance, cfg.minDistance, 1e-8);
  near(follow.currentDistance, cappedBoom, 1e-8);
  scroll(400);
  const requested = cfg.minDistance + 4 * cfg.zoomStep;
  near(follow.distance, requested, 1e-8);
  near(follow.currentDistance, cappedBoom, 1e-8);
  follow.pitch = 0;
  for (let frame = 0; frame < 120; frame++) follow.update(DT);
  near(follow.currentDistance, requested, 1e-8);

  cutaway.reset();
  follow.dispose();
  physics.clear();
  return `${grid} 个入口机位，${walkFrames} 帧直走；轮廓可见采样最少 ${minimum}/15，单帧最大位移 ${maxDelta.toFixed(3)} m；缆车出口仰视限制 ${cappedBoom.toFixed(3)} m，解除后恢复到滚轮设定 ${requested.toFixed(3)} m`;
});

await test('沉廊泊口：走过东闸、贴内柱停步转镜，真实柱面不会遮住汐', () => {
  const physics = new PhysicsSystem();
  const chapel = buildChapelIsland(physics, true);
  addNaveColliders(physics).sync(new NavePuzzles());
  chapel.updateMatrixWorld(true);
  const piers = chapel.getObjectByName(CLOISTER_PIERS);
  assert.ok(piers);
  const mesh = piers.children[0];
  assert.ok(mesh.isInstancedMesh && mesh.count === 14);
  mesh.geometry.computeBoundingBox();
  const m = new THREE.Matrix4();
  const bounds = Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, m);
    return mesh.geometry.boundingBox.clone().applyMatrix4(m.premultiply(mesh.matrixWorld));
  });

  const body = new CharacterBody();
  physics.addBody(body);
  const camera = new THREE.PerspectiveCamera(cfg.fov, 1.53, 0.1, 500);
  const input = new InputManager(new EventBus());
  const look = { x: 0, y: 0 }, move = { x: 0, y: 0 };
  input.getLookDelta = () => look;
  input.getMove = () => move;
  const follow = new CameraFollowSystem(camera, input, { physics });
  follow.compressedTargetFramingWeight = cloisterCameraWeight;
  follow.sightlineColliders = physics.colliders.filter((c) => c.name === CLOISTER_PIERS);
  assert.equal(follow.sightlineColliders.length, mesh.count);
  const target = new THREE.Object3D();
  follow.target = target;
  const cutaway = new OcclusionCutaway(piers);
  cutaway.update(0, camera, target.position, true);
  const shader = { uniforms: {}, fragmentShader: '#include <clipping_planes_fragment>' };
  mesh.material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /dot\(cutF - cutP, cutHorizontal\) > 0\.0/);
  const { cutFocus, cutParams, cutUp, cutNearRange } = shader.uniforms;
  const ray = new THREE.Raycaster();
  const dest = new THREE.Vector3(), dir = new THREE.Vector3(), sample = new THREE.Vector3();
  const focus = new THREE.Vector3(), fragment = new THREE.Vector3(), toFocus = new THREE.Vector3(), horizontal = new THREE.Vector3();
  const walk = (x, z, frames) => {
    dest.set(x, 2, z);
    for (let i = 0; i < frames; i++) {
      dir.subVectors(dest, body.position).setY(0);
      if (dir.length() < 0.025) break;
      dir.normalize().multiplyScalar(gameplay.player.walkSpeed);
      body.velocity.x = dir.x;
      body.velocity.z = dir.z;
      physics.step(DT);
    }
    body.velocity.set(0, 0, 0);
    physics.step(DT);
  };
  let poses = 0, blockedRays = 0, closeHits = 0, settledChecks = 0, uphillChecks = 0, maxYawOffset = 0;
  for (const z of [3.55, 3.25, 3, 2.75, 2.5, 0.55, -2.6, -3, -3.35, -3.58, -8.5, -9, -9.5, -14.5, -15, -15.5]) {
    body.teleport(new THREE.Vector3(...CH3_STAGES.s1.spawn).add(new THREE.Vector3(0, 0.1, 0)));
    for (let i = 0; i < 30; i++) physics.step(DT);
    walk(9.5, z, 1400);
    assert.ok(body.onGround && Math.abs(body.position.z - z) < 0.08);
    for (const x of [8.6, 8.36, 8.23, 8.06, 7.95, 7.79]) {
      walk(x, z, 80);
      assert.ok(body.onGround && body.position.x < 8.7);
      target.position.copy(body.position);
      for (const pitch of [cfg.minPitchDeg * DEG, -0.55, -0.3, -0.1, 0, 0.2, 0.42, 0.65, 0.8, cfg.maxPitchDeg * DEG]) for (let yaw = 0; yaw < 360; yaw += 5) {
        follow.pitch = pitch;
        follow.yaw = yaw * DEG;
        follow.snap();
        follow.update(DT);
        if (z === 3.55 && x === 8.6 && yaw === 225 && pitch === -0.3) {
          for (let i = 0; i < 60; i++) follow.update(DT);
          const chest = target.position.clone().add(new THREE.Vector3(0, 0.9, 0));
          assert.ok(camera.position.distanceTo(chest) < 1, '应在柱前缩短相机距离');
          settledChecks++;
        }
        cutaway.update(0, camera, target.position, true);
        focus.copy(cutFocus.value).z *= -1;
        const up = cutUp.value;
        const [w, h, margin, feet] = cutParams.value;
        const tag = `x=${body.position.x.toFixed(2)}, z=${body.position.z.toFixed(2)}, yaw=${yaw}, pitch=${pitch}`;
        maxYawOffset = Math.max(maxYawOffset, cloisterYawOffset(camera, follow));
        assert.ok(!bounds.some((box) => box.containsPoint(camera.position)), `${tag}：相机进入柱内`);
        if (pitch > 0 && follow.currentDistance <= 0.85) {
          sample.copy(target.position).y += 0.9;
          sample.project(camera);
          if (z === 3.55 && x === 8.6 && yaw === 25 && pitch === cfg.maxPitchDeg * DEG) {
            assert.ok(Math.abs(sample.y) < 1 && Math.abs(sample.z) < 1, '贴柱最大仰角应将汐胸口保留在取景深度内');
          }
          if (Math.abs(sample.y) < 1 && Math.abs(sample.z) < 1) {
            uphillChecks++;
            assert.ok(Math.abs(sample.x) < 1, `${tag}：贴柱仰视时汐胸口从侧边离开画面`);
          }
        }
        poses++;
        for (const height of [0.9, cfg.pivotHeight]) {
          sample.copy(target.position).y += height;
          dir.subVectors(sample, camera.position);
          ray.far = dir.length();
          ray.set(camera.position, dir.normalize());
          for (const hit of ray.intersectObject(mesh, false)) {
            fragment.copy(hit.point).applyMatrix4(camera.matrixWorldInverse);
            const depth = -fragment.z, targetDepth = -focus.z;
            if (depth < camera.near) continue;
            blockedRays++;
            const t = Math.max(depth / targetDepth, 0.01);
            const rim = Math.hypot((fragment.x / t - focus.x) / w, (fragment.y / t - focus.y) / h);
            const oldDepth = depth < targetDepth - Math.min(margin, targetDepth * 0.3);
            if (!oldDepth) closeHits++;
            toFocus.subVectors(focus, fragment);
            horizontal.copy(fragment).addScaledVector(up, -fragment.dot(up));
            assert.ok(targetDepth > 0.3 && (oldDepth || toFocus.dot(horizontal) > 0) && toFocus.dot(up) < feet
              && (rim <= 0.75 || depth <= cutNearRange.value.x), `${tag}：真实柱面仍挡住汐`);
          }
        }
      }
    }
  }
  body.teleport(new THREE.Vector3(...CH3_STAGES.s1.spawn).add(new THREE.Vector3(0, 0.1, 0)));
  for (let i = 0; i < 30; i++) physics.step(DT);
  walk(9.5, -9.6, 1400);
  walk(8.03, -9.6, 90);
  assert.ok(body.onGround && Math.abs(body.position.x - 8.03) < 0.025 && Math.abs(body.position.z + 9.6) < 0.025);
  target.position.copy(body.position);
  follow.yaw = -16 * DEG;
  follow.pitch = 0.12;
  follow.snap();
  for (let i = 0; i < 75; i++) follow.update(DT);
  sample.copy(target.position).y += 0.9;
  fragment.copy(sample).project(camera);
  assert.ok(Math.max(Math.abs(fragment.x), Math.abs(fragment.y), Math.abs(fragment.z)) < 1,
    '第 4 根内柱旁停步，汐不能被移到近裁剪面外');
  dir.subVectors(sample, camera.position);
  ray.far = dir.length();
  ray.set(camera.position, dir.normalize());
  assert.equal(ray.intersectObject(mesh, false).length, 0, '恢复镜头仍须避免柱面');
  maxYawOffset = Math.max(maxYawOffset, cloisterYawOffset(camera, follow));

  const triangles = [[], []];
  const boundsRegion = new THREE.Box3(new THREE.Vector3(-5, -5, -32), new THREE.Vector3(18, 10, 10));
  const vertex = new THREE.Vector3();
  const instanceBounds = new THREE.Box3();
  chapel.traverse((object) => {
    if (!object.isMesh || object.material.transparent) return;
    const geometry = object.geometry;
    geometry.computeBoundingBox();
    const positions = geometry.attributes.position;
    const batch = triangles[Number(object.material.customProgramCacheKey().endsWith('|cutaway-vertical-feet'))];
    for (let i = 0; i < (object.isInstancedMesh ? object.count : 1); i++) {
      if (object.isInstancedMesh) object.getMatrixAt(i, m);
      else m.identity();
      m.premultiply(object.matrixWorld);
      if (!instanceBounds.copy(geometry.boundingBox).applyMatrix4(m).intersectsBox(boundsRegion)) continue;
      for (let j = 0; j < (geometry.index?.count ?? positions.count); j++) {
        vertex.fromBufferAttribute(positions, geometry.index ? geometry.index.getX(j) : j).applyMatrix4(m);
        batch.push(vertex.x, vertex.y, vertex.z);
      }
    }
  });
  const solids = triangles.map((batch) => new MeshBVH(new THREE.BufferGeometry()
    .setAttribute('position', new THREE.Float32BufferAttribute(batch, 3))));
  const visibleSample = (height, lateral = 0) => {
    sample.copy(target.position).y += height;
    sample.x += lateral;
    fragment.copy(sample).project(camera);
    if (Math.max(Math.abs(fragment.x), Math.abs(fragment.y), Math.abs(fragment.z)) >= 1) return false;
    dir.subVectors(sample, camera.position);
    ray.far = dir.length();
    ray.set(camera.position, dir.normalize());
    focus.copy(cutFocus.value).z *= -1;
    const up = cutUp.value;
    const [w, h, margin, feet] = cutParams.value;
    return solids.every((solid, cuttable) => solid.raycast(ray.ray, THREE.FrontSide, 0, ray.far).every((hit) => {
      fragment.copy(hit.point).applyMatrix4(camera.matrixWorldInverse);
      const depth = -fragment.z, targetDepth = -focus.z;
      if (depth < camera.near) return true;
      if (targetDepth <= 0.3 || !cuttable) return false;
      const t = Math.max(depth / targetDepth, 0.01);
      const rim = Math.hypot((fragment.x / t - focus.x) / w, (fragment.y / t - focus.y) / h);
      toFocus.subVectors(focus, fragment);
      horizontal.copy(fragment).addScaledVector(up, -fragment.dot(up));
      return (depth < targetDepth - Math.min(margin, targetDepth * 0.3) || toFocus.dot(horizontal) > 0) &&
        toFocus.dot(up) < feet && (rim <= 0.75 || depth <= cutNearRange.value.x);
    }));
  };
  const visibleBody = () => [0.9, cfg.pivotHeight, 0.55].some((height) => visibleSample(height));
  for (const [x, z, yaw, pitch] of [[8.33, -10.65, -30, 0.3], [7.75, -13.7, -10, 0.1]]) {
    const heading = yaw * DEG;
    const travel = 24 * DT * gameplay.player.walkSpeed;
    walk(9.5, z, 140);
    walk(x + travel * Math.cos(heading), z - travel * Math.sin(heading), 90);
    target.position.copy(body.position);
    follow.yaw = heading;
    follow.pitch = pitch;
    follow.snap();
    follow.update(DT);
    move.x = -1;
    for (let i = 0; i < 24; i++) {
      body.velocity.set(-Math.cos(heading), 0, Math.sin(heading)).multiplyScalar(gameplay.player.walkSpeed);
      physics.step(DT);
      target.position.copy(body.position);
      follow.update(DT);
    }
    body.velocity.set(0, 0, 0);
    move.x = 0;
    assert.ok(body.onGround && Math.hypot(body.position.x - x, body.position.z - z) < 0.08);
    for (const turn of [0, 100, -100]) {
      look.x = turn * DEG;
      follow.update(DT);
      look.x = 0;
      for (let i = 0; i < 75; i++) follow.update(DT);
      if (turn !== 100) {
        cutaway.update(0, camera, target.position, true);
        assert.ok(visibleBody() && nearFadeAlpha(follow.headDistance, cfg.nearFade) > 0,
          '横移或转镜后停步，木栈道护栏和立柱不能同时挡住头、胸和髋');
        maxYawOffset = Math.max(maxYawOffset, cloisterYawOffset(camera, follow));
      }
    }
  }
  const buttressAim = new THREE.Euler();
  const readPitch = () => buttressAim.setFromQuaternion(camera.quaternion, 'YXZ').x;
  let pitchError = 0;
  const measurePitch = () => {
    const pitch = readPitch();
    pitchError = Math.max(pitchError, Math.abs(pitch - follow.pitch));
    return pitch;
  };
  let buttressFrames = 0;
  let stalledPitch = 0, reversedPitch = 0, fadedBody = 0, hiddenBody = 0, wrongPitchFrames = 0;
  const pitchFailures = [];
  for (const z of [4, -2, -8, -14, -20, -26]) {
    body.teleport(dest.set(9.5, 2.06, z));
    for (let i = 0; i < 12; i++) physics.step(DT);
    walk(8.25, z, 60);
    assert.ok(body.onGround && Math.abs(body.position.z - z) < 0.03);
    target.position.copy(body.position);
    for (const yaw of [0, 90, 210, 270, 300]) {
      follow.yaw = yaw * DEG;
      follow.pitch = cfg.minPitchDeg * DEG;
      follow.snap();
      follow.update(DT);
      let previous = measurePitch();
      for (const sign of [-1, 1]) for (let i = 0; i < 180; i++) {
        look.y = sign * (cfg.maxPitchDeg - cfg.minPitchDeg) * DEG / 180;
        follow.update(DT);
        const pitch = measurePitch();
        cutaway.update(0, camera, target.position, true);
        const pitchStep = (previous - pitch) * sign;
        const wrongPitch = pitchStep < 0.001;
        const faded = nearFadeAlpha(follow.headDistance, cfg.nearFade) <= 0;
        const hidden = !visibleBody();
        stalledPitch += Number(Math.abs(pitchStep) < 1e-5);
        reversedPitch += Number(pitchStep < -1e-5);
        wrongPitchFrames += Number(wrongPitch);
        fadedBody += Number(faded);
        hiddenBody += Number(hidden);
        if (wrongPitch || faded || hidden) {
          pitchFailures.push(`${z}/${yaw}/${sign}/${i}: ${previous.toFixed(3)} → ${pitch.toFixed(3)}; pitch=${wrongPitch}, fade=${faded}, mesh/frustum=${hidden}`);
        }
        previous = pitch;
        buttressFrames++;
      }
      look.y = 0;
    }
  }
  let gridPoses = 0;
  let maxGridJitter = 0, gridJitterPose;
  const failures = [];
  const pitches = [cfg.minPitchDeg, -25, -15, -5, 0, 6, 13, 20, 32, 43, cfg.maxPitchDeg];
  const eye = new THREE.Vector3();
  const aim = new THREE.Quaternion();
  const samplePose = (x, z, yaw, pitch) => {
    follow.yaw = yaw * DEG;
    follow.pitch = pitch * DEG;
    follow.snap();
    follow.update(DT);
    eye.copy(camera.position);
    aim.copy(camera.quaternion);
    const fov = camera.fov;
    follow.update(DT);
    if (eye.distanceToSquared(camera.position) > 1e-8 || 1 - Math.abs(aim.dot(camera.quaternion)) > 1e-8 ||
      Math.abs(fov - camera.fov) > 1e-4) for (let i = 0; i < 60; i++) follow.update(DT);
    measurePitch();
    cutaway.update(0, camera, target.position, true);
    gridPoses++;
    maxYawOffset = Math.max(maxYawOffset, cloisterYawOffset(camera, follow));
    if (!visibleBody()) failures.push(`${x.toFixed(2)},${z.toFixed(2)} yaw ${yaw} pitch ${pitch}`);
    const jitter = idleCameraJitter(follow, camera);
    if (jitter > maxGridJitter) {
      maxGridJitter = jitter;
      gridJitterPose = `${x.toFixed(2)},${z.toFixed(2)} yaw ${yaw} pitch ${pitch}`;
    }
  };
  const standAt = (x, z) => {
    const behindArcade = x > 11.4;
    body.teleport(dest.set(behindArcade ? 11.35 : x, 2.06, z));
    for (let i = 0; i < 12; i++) physics.step(DT);
    if (behindArcade) walk(x, z, 60);
    target.position.copy(body.position);
    return body.onGround && Math.abs(body.position.y - 2) <= 0.03;
  };
  for (const [x, z, yaw, pitch] of [[8.04, -9.61, 15.1, 3.275], [7.8, -8, 0, 0], [7.8, -8, 30, 0]]) {
    assert.ok(standAt(x, z));
    follow.yaw = yaw * DEG;
    follow.pitch = pitch * DEG;
    follow.snap();
    for (let i = 0; i < 60; i++) follow.update(DT);
    cutaway.update(0, camera, target.position, true);
    for (const lateral of [-0.13, 0.13]) {
      assert.ok(visibleSample(0.12, lateral), `柱脚遮住汐的靴子：${x},${z} / ${yaw} / ${lateral}`);
    }
  }
  const visibleAtCamera = () => {
    cutaway.update(0, camera, target.position, true);
    return nearFadeAlpha(follow.headDistance, cfg.nearFade) > 0 && visibleBody();
  };
  let railFrames = 0, railReversals = 0, railHolds = 0, railHidden = 0, railIdleDrift = 0, railYawDrift = 0;
  const sweepRail = (yaw) => {
    follow.yaw = yaw * DEG;
    follow.pitch = cfg.minPitchDeg * DEG;
    follow.snap();
    follow.update(DT);
    let previous = measurePitch();
    for (const [sequence, direction] of [[pitches.slice(1), 1], [pitches.slice(0, -1).reverse(), -1]]) {
      for (const next of sequence) {
        look.y = follow.pitch - next * DEG;
        follow.update(DT);
        const pitch = measurePitch();
        const step = direction * (pitch - previous);
        railReversals += Number(step < -1e-7);
        railHolds += Number(Math.abs(step) <= 1e-7);
        railHidden += Number(!visibleAtCamera());
        railFrames++;
        previous = pitch;
      }
      look.y = 0;
      follow.update(DT);
      railIdleDrift = Math.max(railIdleDrift, Math.abs(measurePitch() - previous));
      previous = readPitch();
    }
    look.x = gameConfig.camera.mouseSensitivity;
    follow.update(DT);
    look.x = 0;
    railYawDrift = Math.max(railYawDrift, Math.abs(measurePitch() - previous));
  };
  for (const [x, z, yaw, pitch] of [[8.92, -10.46, -25, 0.35 / DEG], [6.16, -12.14, -145, 0.75 / DEG]]) {
    assert.ok(standAt(x, z));
    samplePose(x, z, yaw, pitch);
  }
  const gridStep = denseCameraSweep ? 1 : 4;
  const yawStep = denseCameraSweep ? 10 : 30;
  for (let iz = 0; iz <= 26; iz += gridStep) {
    const z = -13.7 + iz * 0.22;
    for (let ix = 0; ix <= 47; ix += gridStep) {
      const x = 1.97 + ix * 0.22;
      if (x < 7.55 && (z < -13.1 || z > -10.9)) continue;
      if (!standAt(x, z)) continue;
      for (const pitch of pitches) for (let yaw = -180; yaw < 180; yaw += yawStep) {
        samplePose(x, z, yaw, pitch);
      }
      for (let yaw = -180; yaw < 180; yaw += yawStep) sweepRail(yaw);
    }
  }
  assert.equal(buttressFrames, 10800);
  assert.equal(gridPoses, denseCameraSweep ? 338186 : 7394);
  assert.ok(maxGridJitter < 0.01, `回廊静止机位 ${gridJitterPose}：镜头移动 ${maxGridJitter.toFixed(3)} m`);
  // 598b301, same input and visibility sweeps.
  const main = { wrongPitch: 309, stalledPitch: 0, reversedPitch: 289, fadedBody: 0, hiddenBody: 2407, buttress: 2604,
    grid: denseCameraSweep ? 10874 : 314, railHidden: denseCameraSweep ? 20399 : 580 };
  const railMetrics = `护栏及木栈道 ${railFrames} 帧：反转 ${railReversals}，停滞 ${railHolds}，汐不可见 ${railHidden}（main ${main.railHidden}），静止偏移 ${(railIdleDrift / DEG).toFixed(3)}°，横移视角偏移 ${(railYawDrift / DEG).toFixed(3)}°`;
  assert.equal(railFrames, denseCameraSweep ? 614880 : 13440);
  assert.ok(railReversals === 0 && railHolds === 0 && railHidden <= main.railHidden &&
    railIdleDrift <= 1e-7 && railYawDrift <= 1e-7, railMetrics);
  const metrics = `扶壁 ${pitchFailures.length}/${buttressFrames}（main ${main.buttress}）：低响应 ${wrongPitchFrames}，停滞 ${stalledPitch}，反转 ${reversedPitch}，全隐淡出 ${fadedBody}，遮挡或裁切 ${hiddenBody}；护栏及木栈道全身不可见 ${failures.length}/${gridPoses}（main ${main.grid}）`;
  assert.ok(wrongPitchFrames <= main.wrongPitch && stalledPitch <= main.stalledPitch && reversedPitch <= main.reversedPitch &&
    fadedBody <= main.fadedBody && hiddenBody <= main.hiddenBody && pitchFailures.length <= main.buttress && failures.length <= main.grid, [
    metrics,
    `${pitchFailures.length}/${buttressFrames} 帧贴扶壁时俯仰失灵或汐不可见：${pitchFailures.slice(0, 5).join('; ')}`,
    `${failures.length}/${gridPoses} 个机位中汐全身不可见：${failures.slice(0, 12).join('; ')}`,
  ].join('\n'));
  for (const [x, z, start] of [[8.13, -9.64, 37.08], [8.30, -9.33, 7]]) {
    const yaw = -16 * DEG;
    const travel = 24 * DT * gameplay.player.walkSpeed;
    assert.ok(standAt(x + travel * Math.cos(yaw), z - travel * Math.sin(yaw)));
    follow.yaw = yaw;
    follow.pitch = start * DEG;
    follow.snap();
    follow.update(DT);
    move.x = -1;
    for (let i = 0; i < 24; i++) {
      body.velocity.set(-Math.cos(yaw), 0, Math.sin(yaw)).multiplyScalar(gameplay.player.walkSpeed);
      physics.step(DT);
      target.position.copy(body.position);
      follow.update(DT);
    }
    body.velocity.set(0, 0, 0);
    move.x = 0;
    assert.ok(Math.hypot(target.position.x - x, target.position.z - z) < 0.02);
    for (let i = 0; i < 60; i++) follow.update(DT);
    let previous = measurePitch();
    const limit = cfg.maxPitchDeg * DEG;
    while (follow.pitch < limit - 1e-7) {
      look.y = -Math.min(36 * DT / 0.110 * gameConfig.camera.mouseSensitivity, limit - follow.pitch);
      follow.update(DT);
      const pitch = measurePitch();
      assert.ok(pitch > previous && visibleAtCamera(), `护栏 ${x},${z}：抬镜应单调上升，且汐应保持可见`);
      previous = pitch;
    }
    look.y = 0;
    for (let i = 0; i < 600; i++) {
      follow.update(DT);
      near(readPitch(), previous, 1e-7, '贴护栏抬镜后停手不应回跳');
    }
    look.x = gameConfig.camera.mouseSensitivity;
    look.y = gameConfig.camera.mouseSensitivity;
    follow.update(DT);
    look.x = 0;
    look.y = 0;
    near(measurePitch(), previous - gameConfig.camera.mouseSensitivity, 1e-7, '贴护栏斜向移动鼠标时俯仰应等于输入');
    assert.ok(visibleAtCamera(), `护栏 ${x},${z}：停手及横移视角后汐应保持可见`);
  }
  assert.ok(standAt(8.33, -10.65));
  follow.yaw = -95 * DEG;
  follow.pitch = 25 * DEG;
  follow.snap();
  for (let i = 0; i < 60; i++) follow.update(DT);
  const beforePitch = readPitch();
  look.y = -0.0025;
  follow.update(DT);
  look.y = 0;
  const afterPitch = readPitch();
  const pitchStep = afterPitch - beforePitch;
  near(pitchStep, gameConfig.camera.mouseSensitivity, 1e-7, '贴柱补位时单帧抬镜应等于输入');
  let idlePitchDrift = 0;
  for (let i = 0; i < 60; i++) {
    follow.update(DT);
    idlePitchDrift = Math.max(idlePitchDrift, Math.abs(readPitch() - afterPitch));
  }
  assert.ok(idlePitchDrift < 1e-5, `小幅抬镜停手后俯仰回跳：${(idlePitchDrift / DEG).toFixed(3)}°`);
  near(pitchError, 0, 1e-7, '回廊的画面俯仰应等于输入俯仰');
  cutaway.update(0, camera, target.position, false);
  assert.equal(cutFocus.value.z, 0);
  assert.equal(settledChecks, 1);
  assert.equal(blockedRays, 0, '碰撞保护应让相机与汐之间没有柱面');
  assert.ok(maxYawOffset <= 1, `相机与移动朝向相差 ${maxYawOffset.toFixed(3)}°`);
  return `${metrics}；${railMetrics}；${poses} 个机位无穿柱、${blockedRays} 个真实柱面交点不遮挡（含 ${closeHits} 个过近片元）；${uphillChecks} 个近身仰视机位无侧向裁切；单帧抬镜 ${(pitchStep / DEG).toFixed(3)}°，停手偏移 ${(idlePitchDrift / DEG).toFixed(3)}°；最大朝向偏差 ${maxYawOffset.toFixed(3)}°；静止位移 ${maxGridJitter.toFixed(3)} m`;
});

await test('沉廊泊口：冲刺贴柱后抬镜，近距离镜头仍框住汐', () => {
  const sensitivity = gameConfig.camera.mouseSensitivity;
  const run = (initialYawOffset, secondRoute = false) => {
    const physics = new PhysicsSystem();
    const chapel = buildChapelIsland(physics, true);
    chapel.updateMatrixWorld(true);
    const piers = chapel.getObjectByName(CLOISTER_PIERS);
    const cutaway = new OcclusionCutaway(piers);
    const puzzles = new NavePuzzles();
    const colliders = addNaveColliders(physics);
    const camera = new THREE.PerspectiveCamera(cfg.fov, 4 / 3, 0.1, 500);
    const events = new EventBus();
    const input = new InputManager(events);
    const follow = new CameraFollowSystem(camera, input, { physics, events });
    follow.compressedTargetFramingWeight = cloisterCameraWeight;
    follow.sightlineColliders = physics.colliders.filter((c) => c.name === CLOISTER_PIERS);
    const spawn = new THREE.Vector3(...CH3_STAGES.s1.spawn);
    const heading = new THREE.Vector3(...CH3_STAGES.s1.look).sub(spawn);
    const rig = createPlayer({ input, events, assets: { has: () => false, getAnimations: () => [] } },
      physics, spawn.add(new THREE.Vector3(0, 0.1, 0)), () => follow.moveYaw);
    const target = rig.entity.object3D;
    follow.target = target;
    follow.yaw = Math.atan2(-heading.x, -heading.z);
    follow.pitch = Math.atan2(heading.y - 1.35, Math.hypot(heading.x, heading.z));
    follow.snap();
    let maxYawOffset = 0;
    const frame = (n) => {
      for (let i = 0; i < n; i++) {
        input.beginFrame();
        puzzles.fixedUpdate(DT);
        colliders.sync(puzzles);
        rig.entity.fixedUpdate(DT);
        physics.step(DT);
        rig.body.afterPhysics();
        rig.entity.update(DT, 1);
        follow.update(DT);
        cutaway.update(DT, camera, target.position, true);
        maxYawOffset = Math.max(maxYawOffset, cloisterYawOffset(camera, follow));
        input.endFrame();
      }
    };
    const mouse = (x, y) => {
      input.addLook(sensitivity * x, sensitivity * y);
      frame(60);
    };
    const key = (code, down) => input.setRaw('kbm', code, down);
    const shader = { uniforms: {}, fragmentShader: '#include <clipping_planes_fragment>' };
    cutaway.update(0, camera, target.position, true);
    piers.children[0].material.onBeforeCompile(shader);
    const focus = shader.uniforms.cutFocus.value;
    const up = shader.uniforms.cutUp.value;
    const params = shader.uniforms.cutParams.value;
    const nearRange = shader.uniforms.cutNearRange.value;
    const chest = new THREE.Vector3(), direction = new THREE.Vector3(), fragment = new THREE.Vector3();
    const delta = new THREE.Vector3(), horizontal = new THREE.Vector3();
    const ray = new THREE.Raycaster();
    const check = (label, clearSightline = false) => {
      chest.copy(target.position).y += 0.9;
      chest.project(camera);
      assert.ok(focus.z > 0.3 && Math.abs(chest.x) < 0.85 && Math.abs(chest.y) < 0.85
        && Math.abs(chest.z) < 1, `${label}：汐胸口离开画面或透视焦点关闭`);
      for (const h of [0.9, cfg.pivotHeight]) for (const x of [-0.13, 0, 0.13]) {
        chest.copy(target.position).x += x;
        chest.y += h;
        direction.subVectors(chest, camera.position);
        ray.far = direction.length();
        ray.set(camera.position, direction.normalize());
        for (const hit of ray.intersectObject(piers.children[0], false)) {
          fragment.copy(hit.point).applyMatrix4(camera.matrixWorldInverse);
          const depth = -fragment.z;
          if (depth < camera.near) continue;
          assert.ok(!clearSightline, `${label}：真实柱面挡住视线`);
          delta.set(focus.x, focus.y, -focus.z).sub(fragment);
          horizontal.copy(fragment).addScaledVector(up, -fragment.dot(up));
          const inFront = depth < focus.z - Math.min(params.z, focus.z * 0.3) || delta.dot(horizontal) > 0;
          const t = Math.max(depth / focus.z, 0.01);
          const rim = Math.hypot((fragment.x / t - focus.x) / params.x, (fragment.y / t - focus.y) / params.y);
          assert.ok(inFront && delta.dot(up) < params.w && (rim <= 0.75 || depth <= nearRange.x),
            `${label}：真实柱面仍挡住汐`);
        }
      }
    };
    const hold = (seconds, ...keys) => {
      for (const code of keys) key(code, true);
      frame(Math.round(seconds / DT));
      for (const code of keys) key(code, false);
    };
    if (secondRoute) {
      frame(60);
      mouse(190, 0);
      hold(4.8, 'KeyW');
      hold(1, 'KeyA');
      hold(5.2, 'ShiftLeft', 'KeyW');
      hold(1.5, 'KeyA');
      mouse(325, 90);
      hold(3, 'KeyA');
      mouse(420, 160);
      mouse(180, -80);
      hold(1.6, 'KeyW');
      frame(60);
      assert.ok(rig.body.onGround && rig.body.body.actualVelocity.length() < 0.01);
      check('W1.6', true);
      assert.ok(maxYawOffset <= 1, `相机与移动朝向相差 ${maxYawOffset.toFixed(3)}°`);
      cutaway.reset();
      follow.dispose();
      physics.clear();
      return `最大朝向偏差 ${maxYawOffset.toFixed(3)}°`;
    }
    mouse(initialYawOffset / -sensitivity, 0);
    hold(6.4, 'KeyW', 'ShiftLeft');
    assert.ok(target.position.z < -8 && rig.body.onGround);
    hold(3.5, 'KeyA');
    frame(60);
    assert.ok(rig.body.onGround && rig.body.body.actualVelocity.length() < 0.01);
    mouse(85, 105);
    check('+85,+105');
    mouse(280, 0);
    check('+280,0');
    mouse(110, -140);
    check('+110,-140');
    const boom = follow.currentDistance;
    const depth = focus.z;
    if (initialYawOffset !== 0) {
      assert.ok(boom < 0.3 && follow.pitch > 0.1, '应覆盖抬镜时的压缩机位');
      const replayPitch = follow.pitch;
      for (const pitch of [-0.25, -0.1, 0, 0.07, 0.1, 0.2, 0.3, 0.42]) {
        mouse(0, (follow.pitch - pitch) / sensitivity);
        check(`pitch=${pitch}`);
      }
      mouse(0, (follow.pitch - replayPitch) / sensitivity);
      key('KeyW', true);
      frame(15);
      key('KeyW', false);
    }
    assert.ok(maxYawOffset <= 1, `相机与移动朝向相差 ${maxYawOffset.toFixed(3)}°`);
    cutaway.reset();
    follow.dispose();
    physics.clear();
    return `boom ${boom.toFixed(3)} m / focus ${depth.toFixed(3)} m / 最大朝向偏差 ${maxYawOffset.toFixed(3)}°`;
  };
  return `默认出发 ${run(0)}；偏航出发 ${run(-0.33)}；第二条跑法 ${run(0, true)}`;
});

await test('沉钟灯塔：底层镜六档及东西楼梯，镜框与踏步不遮住汐', () => {
  const physics = new PhysicsSystem();
  const root = buildChapelIsland(physics, false, false, true);
  const puzzles = new BellTowerPuzzles();
  puzzles.toggleWellSluice();
  for (let i = 0; i < 240; i++) puzzles.fixedUpdate(DT);
  const art = new BellTowerArt(undefined, puzzles);
  root.add(art.root);
  root.updateMatrixWorld(true);
  const center = new THREE.Vector3(...BASE_MIRROR_POS);
  const mirror = art.root.children.find((o) => o.isGroup && o.position.equals(center));
  assert.ok(mirror);
  const opaque = [];
  mirror.traverse((o) => { if (o.isMesh && !o.material.transparent) opaque.push(o); });

  const treads = [], stairSolids = [], baseStairSolids = [];
  const m = new THREE.Matrix4(), inverse = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), scale = new THREE.Vector3();
  const { x, baseY, z } = TOWER_CENTER;
  const baseStairs = root.getObjectByName(TOWER_BASE_STAIRS);
  assert.ok(baseStairs);
  for (const batch of [...root.children, ...baseStairs.children].filter((o) => o.isInstancedMesh)) {
    for (let i = 0; i < batch.count; i++) {
      batch.getMatrixAt(i, m);
      m.premultiply(batch.matrixWorld).decompose(p, q, scale);
      const tread = Math.abs(Math.abs(p.x - x) - 4.3) < 0.01 && Math.abs(scale.y - 0.24) < 0.01;
      const rail = Math.abs(Math.abs(Math.abs(p.x - x) - 4.3) - 0.8) < 0.01 && scale.x <= 0.13 && scale.z <= 0.13;
      if ((!tread && !rail) || p.y < baseY || p.y > baseY + 21 || Math.abs(p.z - z) > 3.51) continue;
      const mesh = new THREE.Mesh(batch.geometry, batch.material);
      mesh.matrixWorld.copy(m);
      mesh.geometry.computeBoundingBox();
      (batch.parent === baseStairs ? baseStairSolids : stairSolids).push(mesh);
      if (tread) treads.push(mesh);
    }
  }
  assert.equal(treads.length, 80);
  assert.ok(stairSolids.length + baseStairSolids.length > treads.length);
  const camera = new THREE.PerspectiveCamera(cfg.fov, 4 / 3, 0.1, 400);
  const input = new InputManager(new EventBus());
  const look = { x: 0, y: 0 };
  input.getLookDelta = () => look;
  const follow = new CameraFollowSystem(camera, input, { physics });
  const chamber = new THREE.Box3(new THREE.Vector3(x - 5.3, baseY, z - 5.3), new THREE.Vector3(x + 5.3, baseY + 20, z + 5.3));
  follow.indoorVolumes = [chamber];
  follow.lowerPivotInTightSpace = true;
  follow.targetFramingWeight = (at) => chamber.containsPoint(at) ? 1 : 0;
  follow.headOccluders = physics.colliders.filter((collider) => collider.cameraOnly && collider.name === TOWER_BASE_STAIRS);
  const target = new THREE.Object3D();
  follow.target = target;
  const cutaway = new OcclusionCutaway(root);
  cutaway.update(0, camera, target.position, true);
  const shaderFor = (mesh) => {
    const shader = { uniforms: {}, fragmentShader: '#include <clipping_planes_fragment>' };
    mesh.material.onBeforeCompile(shader);
    return shader;
  };
  const mirrorShader = shaderFor(opaque[0]);
  assert.match(mirrorShader.fragmentShader, /dot\(cutF - cutP, cutHorizontal\) > 0\.0/);
  const { cutFocus, cutUp, cutParams, cutNearRange } = mirrorShader.uniforms;
  const ray = new THREE.Raycaster();
  const dir = new THREE.Vector3(), point = new THREE.Vector3(), projected = new THREE.Vector3();
  const fragment = new THREE.Vector3(), focus = new THREE.Vector3(), delta = new THREE.Vector3(), horizontal = new THREE.Vector3();
  const body = new CharacterBody();
  physics.addBody(body);
  let poses = 0, closeMirrorHits = 0, stairPoses = 0;
  const aim = new THREE.Euler();
  let pitchError = 0;
  const measurePitch = () => {
    const pitch = aim.setFromQuaternion(camera.quaternion, 'YXZ').x;
    pitchError = Math.max(pitchError, Math.abs(pitch - follow.pitch));
  };

  const renderPose = (pitch, yaw) => {
    follow.pitch = pitch;
    follow.yaw = yaw * DEG;
    follow.snap();
    follow.update(DT);
    measurePitch();
    cutaway.update(0, camera, target.position, true);
    focus.copy(cutFocus.value).z *= -1;
    poses++;
  };
  assert.match(shaderFor(baseStairSolids[0]).fragmentShader, /dot\(cutF - cutP, cutHorizontal\) > 0\.0/);
  const visible = (height, meshes, vertical) => {
    point.copy(target.position).y += height;
    projected.copy(point).project(camera);
    if (Math.max(Math.abs(projected.x), Math.abs(projected.y), Math.abs(projected.z)) >= 1) return null;
    dir.subVectors(point, camera.position);
    ray.far = dir.length();
    ray.set(camera.position, dir.normalize());
    const [w, h, margin, feet] = cutParams.value;
    const up = cutUp.value;
    return !ray.intersectObjects(meshes, false).some(({ point: hit }) => {
      fragment.copy(hit).applyMatrix4(camera.matrixWorldInverse);
      const depth = -fragment.z;
      if (depth < camera.near) return false;
      const oldDepth = depth < -focus.z - Math.min(margin, -focus.z * 0.3);
      if (meshes === opaque && !oldDepth) closeMirrorHits++;
      const t = Math.max(depth / -focus.z, 0.01);
      const rim = Math.hypot((fragment.x / t - focus.x) / w, (fragment.y / t - focus.y) / h);
      delta.subVectors(focus, fragment);
      horizontal.copy(fragment).addScaledVector(up, -fragment.dot(up));
      return !(-focus.z > 0.3 && (oldDepth || vertical && delta.dot(horizontal) > 0) && delta.dot(up) < feet &&
        (rim <= 0.75 || depth <= cutNearRange.value.x));
    });
  };
  const visibleThroughStairs = (height) => visible(height, stairSolids, false) && visible(height, baseStairSolids, true);
  const settle = (at) => {
    body.teleport(new THREE.Vector3(...at).add(new THREE.Vector3(0, 0.08, 0)));
    for (let i = 0; i < 30; i++) physics.step(DT);
    assert.ok(body.onGround);
    target.position.copy(body.position);
  };
  settle([2.5, baseY, -91.225]);
  const underStair = new THREE.Vector3(3.3, baseY, -91.225);
  for (let i = 0; i < 45; i++) {
    body.velocity.copy(dir.subVectors(underStair, body.position).setY(0).multiplyScalar(30).clampLength(0, 3));
    physics.step(DT);
  }
  body.velocity.set(0, 0, 0);
  assert.ok(body.onGround && body.position.distanceTo(underStair) < 0.01);
  target.position.copy(body.position);
  renderPose(-0.6, 210);
  for (let i = 0; i < 60; i++) {
    assert.ok(follow.currentDistance > 0.5 &&
      nearFadeAlpha(follow.headDistance, gameplay.camera.nearFade) === 1, '东梯下停步时相机不能卡在汐的头部');
    follow.update(DT);
  }
  const mirrorView = new THREE.Object3D();
  mirrorView.position.set(3.6, 13.6, -87.4);
  mirrorView.lookAt(0.4, 12.2, -91.8);
  const returnFromMirror = () => {
    follow.enterPuzzleView(mirrorView, { fov: 55, freeLook: false });
    for (let i = 0; i < 48; i++) follow.update(DT);
    follow.exitPuzzleView();
    for (let i = 0; i < 48; i++) follow.update(DT);
  };
  let gapHeadChecks = 0;
  let maxIdleSweeps = 0;
  const gapPoses = [[3.73, -91.19], [3.5, -91.19], [3.4, -91.45],
    ...[3.95, 4.05, 4.15].flatMap((x) => [-91.18, -91.23, -91.28].map((z) => [x, z]))];
  for (const [x, z] of gapPoses) {
    for (const turnPx of [-125, -57, -197, -337]) {
      settle([x, baseY, z]);
      renderPose(-0.004 * DEG, -18.2);
      returnFromMirror();
      for (let i = 0; i < 144; i++) follow.update(DT);
      let remaining = turnPx * gameConfig.camera.mouseSensitivity;
      while (Math.abs(remaining) > 1e-8) {
        look.x = THREE.MathUtils.clamp(remaining, -0.0125, 0.0125);
        remaining -= look.x;
        follow.update(DT);
      }
      look.x = 0;
      for (let i = 0; i < 222; i++) follow.update(DT);
      measurePitch();
      cutaway.update(0, camera, target.position, true);
      focus.copy(cutFocus.value).z *= -1;
      assert.ok(visibleThroughStairs(1.65) && visible(1.65, opaque, true),
        `底层镜与东梯之间横转后汐的头部出框或被遮挡：${x},${z} / ${turnPx}px → ${projected.toArray()}`);
      if (turnPx === -125) {
        const sphereCast = physics.sphereCast;
        const idleEye = camera.position.clone();
        let frameSweeps = 0;
        physics.sphereCast = (...args) => {
          frameSweeps++;
          return sphereCast.apply(physics, args);
        };
        try {
          for (let i = 0; i < 120; i++) {
            frameSweeps = 0;
            follow.update(DT);
            maxIdleSweeps = Math.max(maxIdleSweeps, frameSweeps);
            assert.ok(idleEye.distanceTo(camera.position) < 1e-7 && frameSweeps <= 64,
              `底层镜横转后静止镜头移动或重复扫描：${x},${z} / ${frameSweeps}`);
          }
        } finally {
          physics.sphereCast = sphereCast;
        }
      }
      gapHeadChecks++;
    }
  }
  settle([4.05, baseY, -91.23]);
  renderPose(0, -18.2);
  returnFromMirror();
  const cast = physics.sphereCast;
  let frameSweeps = 0;
  let maxTurnSweeps = 0;
  physics.sphereCast = (...args) => {
    frameSweeps++;
    return cast.apply(physics, args);
  };
  const turnFrame = () => {
    frameSweeps = 0;
    follow.update(DT);
    maxTurnSweeps = Math.max(maxTurnSweeps, frameSweeps);
  };
  try {
    for (let i = 0; i < 144; i++) {
      look.x = 0.025;
      turnFrame();
      if (i !== 58) continue;
      cutaway.update(0, camera, target.position, true);
      focus.copy(cutFocus.value).z *= -1;
      assert.ok(visibleThroughStairs(1.65) && follow.hasHeadSightline(physics, target.position, camera.position),
        '东梯旁水平转镜：已挖空的踏步不能触发头部恢复');
    }
    look.x = 0;

    settle([4.05, baseY, -91.23]);
    renderPose(0, -18.2);
    returnFromMirror();
    for (let i = 0; i < 22; i++) {
      look.y = 0.025;
      follow.update(DT);
    }
    look.y = 0;
    for (let remaining = (60 + 18.2) * DEG; remaining > 1e-8;) {
      look.x = -Math.min(remaining, 0.025);
      remaining += look.x;
      turnFrame();
    }
    look.x = 0;
    for (let i = 0; i < 120; i++) follow.update(DT);
    measurePitch();
    cutaway.update(0, camera, target.position, true);
    focus.copy(cutFocus.value).z *= -1;
    assert.ok(visibleThroughStairs(1.65) && visible(1.65, opaque, true),
      `东梯旁下看横转后汐的头部出框或被遮挡：${projected.toArray()}`);
    assert.ok(maxTurnSweeps <= 544, `东梯旁连续转镜扫描过多：${maxTurnSweeps} 次/帧`);
  } finally {
    physics.sphereCast = cast;
  }

  settle([2.8, baseY, -90.87]);
  renderPose(-0.3, 250);
  returnFromMirror();
  look.x = follow.yaw - 80 * DEG;
  look.y = follow.pitch + 0.55;
  follow.update(DT);
  look.x = look.y = 0;
  for (let i = 0; i < 120; i++) follow.update(DT);
  const mirrorJitter = idleCameraJitter(follow, camera);
  assert.ok(mirrorJitter < 0.01, `退出底层镜后静止机位：镜头移动 ${mirrorJitter.toFixed(3)} m`);
  settle([2.8, baseY, -90.8]);
  renderPose(-0.3, 250);
  returnFromMirror();
  follow.yaw = 90 * DEG;
  for (const pitch of [-0.35, 0.3]) {
    follow.pitch = pitch;
    for (let i = 0; i < 90; i++) follow.update(DT);
    cutaway.update(0, camera, target.position, true);
    focus.copy(cutFocus.value).z *= -1;
    assert.equal(nearFadeAlpha(follow.headDistance, gameplay.camera.nearFade), 1, '退出底层镜后转向东梯并停步时，汐不能维持淡出');
    assert.ok(visibleThroughStairs(0.9), '退出底层镜后的备用机位不能被东梯遮住');
  }
  renderPose(-0.6, 90);
  look.y = -0.008;
  for (let step = 0; step < 180; step++) {
    follow.update(DT);
    measurePitch();
  }
  look.y = 0;
  const sensitivity = gameConfig.camera.mouseSensitivity;
  const pxPerFrame = 36 * DT / 0.110;
  let sweepPoses = 0, sweepFrames = 0, sweepSamples = 0, sweepHidden = 0, sweepFaded = 0;
  let maxMirrorJitter = mirrorJitter;
  const measureVisibility = () => {
    cutaway.update(0, camera, target.position, true);
    focus.copy(cutFocus.value).z *= -1;
    sweepHidden += Number(![0.55, 0.9, 1.35, 1.52].some((h) => visibleThroughStairs(h) && visible(h, opaque, true)));
    sweepFaded += Number(nearFadeAlpha(follow.headDistance, cfg.nearFade) <= 0.02);
    sweepSamples++;
  };
  const mirrorStep = denseCameraSweep ? 1 : 2;
  for (let ix = -9; ix <= 9; ix += mirrorStep) for (let iz = -9; iz <= 9; iz += mirrorStep) {
    const sx = center.x + ix * 0.25, sz = center.z + iz * 0.25;
    if (Math.hypot(sx - center.x, sz - center.z) >= 2.3) continue;
    body.teleport(point.set(sx, baseY + 0.08, sz));
    for (let i = 0; i < 30; i++) physics.step(DT);
    if (!body.onGround || Math.abs(body.position.y - baseY) > 2.2 ||
      Math.hypot(body.position.x - center.x, body.position.z - center.z) >= 2.3 ||
      Math.hypot(body.position.x - sx, body.position.z - sz) > 0.06) continue;
    target.position.copy(body.position);
    for (let yaw = 0; yaw <= 180; yaw += denseCameraSweep ? 10 : 30) {
      follow.yaw = 250 * DEG;
      follow.pitch = -0.3;
      follow.snap();
      follow.update(DT);
      returnFromMirror();
      assert.ok(!follow.blending);
      look.x = follow.yaw - yaw * DEG;
      look.y = 1;
      follow.update(DT);
      look.x = look.y = 0;
      for (let i = 0; i < 60; i++) follow.update(DT);
      assert.equal(follow.pitch, cfg.minPitchDeg * DEG);
      let frame = 0;
      for (let pixels = 0; pixels < 772;) {
        const step = Math.min(pxPerFrame, 772 - pixels);
        pixels += step;
        look.y = -step * sensitivity;
        follow.update(DT);
        measurePitch();
        if (++frame % 12 === 0 || pixels === 772) measureVisibility();
        sweepFrames++;
      }
      look.y = 0;
      for (let i = 0; i < 60; i++) {
        follow.update(DT);
        measurePitch();
      }
      const jitter = idleCameraJitter(follow, camera);
      maxMirrorJitter = Math.max(maxMirrorJitter, jitter);
      assert.ok(jitter < 0.01, `底层镜 ${sx},${sz} / ${yaw}：静止镜头移动 ${jitter.toFixed(3)} m`);
      sweepPoses++;
    }
  }
  assert.equal(sweepPoses, denseCameraSweep ? 3154 : 329);
  assert.equal(sweepSamples, sweepPoses * 12);
  const mainSweep = denseCameraSweep ? { hidden: 975, faded: 843 } : { hidden: 2, faded: 1 };
  assert.ok(sweepHidden <= mainSweep.hidden && sweepFaded <= mainSweep.faded,
    `灯塔抬镜 ${sweepSamples} 帧：遮挡或裁切 ${sweepHidden}（main ${mainSweep.hidden}），淡出 ${sweepFaded}（main ${mainSweep.faded}）`);
  for (const stop of [0, 12.5, 27.5]) {
    settle([2.75, baseY, -90.88]);
    renderPose(-0.3, 250);
    returnFromMirror();
    look.x = follow.yaw - 90 * DEG;
    look.y = follow.pitch + 20 * DEG;
    follow.update(DT);
    look.x = look.y = 0;
    for (let i = 0; i < 60; i++) follow.update(DT);
    while (follow.pitch < stop * DEG - 1e-7) {
      look.y = -Math.min(pxPerFrame * sensitivity, stop * DEG - follow.pitch);
      follow.update(DT);
      measurePitch();
    }
    for (const [frames, dx, dy] of [[600, 0, 0], [1, 1, 0], [12, pxPerFrame, 0], [1, 1, -1], [60, 0, 0]]) {
      look.x = dx * sensitivity;
      look.y = dy * sensitivity;
      for (let i = 0; i < frames; i++) {
        follow.update(DT);
        measurePitch();
      }
    }
  }
  for (let detent = 0; detent < MIRROR_STEPS; detent++) {
    puzzles.baseMirrorStep = detent;
    art.sync(puzzles, 0, null);
    mirror.updateMatrixWorld(true);
    for (const part of opaque) {
      const vertices = part.geometry.attributes.position;
      for (let i = 0; i < vertices.count; i++) {
        point.fromBufferAttribute(vertices, i).applyMatrix4(part.matrixWorld).sub(center);
        assert.ok(Math.hypot(point.x, point.z) <= MIRROR_BODY_RADIUS + 1e-6 && point.y >= -1e-6 &&
          point.y <= MIRROR_BODY_HEIGHT + 1e-6, '底层镜的实体几何须包含在角色碰撞体内');
      }
    }
    for (const zOffset of [0.52, 0.14, -0.2, -0.76]) {
      settle([2.22, baseY, center.z + zOffset]);
      for (const pitch of [-0.42, -0.3, -0.1, 0.15]) for (let yaw = 60; yaw <= 120; yaw += 5) {
        renderPose(pitch, yaw);
        for (const height of [0.65, 0.9, 1.35]) {
          assert.notEqual(visible(height, opaque, true), false, `第 ${detent} 档，${zOffset} / ${yaw} / ${pitch}：真实镜面遮住汐`);
        }
      }
    }
    settle([2.3063, baseY, -90.3619]);
    renderPose(0.65, 15);
    assert.ok(visible(0.9, opaque, true), '贴镜仰视时镜座不能挡住汐');
    assert.ok(nearFadeAlpha(follow.headDistance, gameplay.camera.nearFade) > 0.5, '贴镜不能挤没汐');
    settle([2.2947, baseY, -89.2038]);
    renderPose(0.65, 45);
    assert.ok(visibleThroughStairs(0.65) && visibleThroughStairs(0.9), '从东梯下仰视时踏步和扶手不能挡住汐');
    assert.ok(nearFadeAlpha(follow.headDistance, gameplay.camera.nearFade) > 0.5, '东梯不能挤没汐');

    for (let flight = 0; flight < 5; flight++) {
      const side = flight % 2 === 0 ? 1 : -1;
      for (const t of [0.15, 0.5, 0.85, 0.96]) {
        settle([x + side * 4.3, baseY + 4 * (flight + t), z - side * (7 * t - 3.5)]);
        for (const pitch of [-0.55, -0.25, 0, 0.25, 0.55]) for (let yaw = 0; yaw < 360; yaw += 15) {
          renderPose(pitch, yaw);
          const tag = `第 ${detent} 档，楼梯 ${flight + 1} / ${t} / ${yaw} / ${pitch}`;
          stairPoses++;
          assert.ok(nearFadeAlpha(follow.headDistance, gameplay.camera.nearFade) > 0.02 &&
            [0.65, 0.9, 1.35, 1.52].some(visibleThroughStairs), `${tag}：汐被楼梯挡住`);
          for (const tread of treads) {
            point.copy(camera.position).applyMatrix4(inverse.copy(tread.matrixWorld).invert());
            assert.ok(!tread.geometry.boundingBox.containsPoint(point), `${tag}：相机穿进楼梯踏步`);
          }
        }
      }
    }
  }
  assert.ok(closeMirrorHits > 0, '须覆盖原深度余量内的镜框片元');
  near(pitchError, 0, 1e-7, '沉钟灯塔的画面俯仰应等于输入俯仰');
  cutaway.reset();
  follow.dispose();
  art.dispose();
  physics.clear();
  return `${poses} 个机位；${closeMirrorHits} 个近身镜框片元通过遮挡透视；${gapHeadChecks} 个底层镜与东梯之间横转后头部可见，静止扫描最多 ${maxIdleSweeps} 次/帧，连续转镜最多 ${maxTurnSweeps} 次/帧；底层镜退出后两种俯仰及 ${stairPoses} 个楼梯机位可见；${sweepPoses} 个西向机位的 ${sweepFrames} 帧俯仰等于输入，${sweepSamples} 个可见性样本：遮挡或裁切 ${sweepHidden}（main ${mainSweep.hidden}），淡出 ${sweepFaded}（main ${mainSweep.faded}），静止位移 ${maxMirrorJitter.toFixed(3)} m`;
});

let failed = 0;
for (const [name, err, note] of results) {
  if (err) {
    failed++;
    console.log(`✗ ${name}\n   ${err.message}`);
  } else console.log(`✓ ${name}${note ? `\n   ${note}` : ''}`);
}
console.log(failed ? `\n${failed} 项失败` : `\n相机校验全部通过（${results.length} 项）`);
process.exit(failed ? 1 : 0);
