import * as THREE from 'three';

const PATCHED = Symbol('occlusionCutaway');
const VERTICAL_OCCLUDERS = new WeakSet<THREE.Material>();
const FEET_OCCLUDERS = new WeakSet<THREE.Material>();
const SWEEP_INTERVAL = 0.5;
/** 视窗半宽 / 半高（m，在汐的深度上）、中心离脚底的高度 */
const HALF_W = 0.6;
const HALF_H = 1.05;
const CENTER_Y = 0.9;
/** 只挖比汐近这么多（m）的片元，汐脚边的地面不挖；相机被推得很近时按焦点深度的 30% 缩小（窄楼梯里贴着相机的台阶底面也挖开） */
const DEPTH_MARGIN = 0.45;
/** 比汐近、离镜头 0.8 m 内的美术几何整片挖掉，1.4 m 外不挖（中间渐隐） */
const NEAR_RANGE = new THREE.Vector2(0.8, 1.4);
/** 只挖高于汐脚底这么多（m）的片元：前方的地面、台阶面保留，挡住身体的岩石 / 墙 / 台阶侧板挖开 */
const FEET_CLEARANCE = 0.3;

/** 汐胸口（视空间，z 取正 = 深度；z = 0 关闭） */
const FOCUS = new THREE.Vector3();
/** 视空间里的世界向上方向 */
const UP = new THREE.Vector3();
/** x, y = 窗口半宽 / 半高，z = 深度余量，w = 脚底到焦点的高度 − 脚底余量 */
const PARAMS = new THREE.Vector4(HALF_W, HALF_H, DEPTH_MARGIN, CENTER_Y - FEET_CLEARANCE);
const FEET_PARAMS = new THREE.Vector4(HALF_W, 1.3, DEPTH_MARGIN, CENTER_Y);

const rayFocus = new THREE.Vector3();
const fragment = new THREE.Vector3();
const horizontal = new THREE.Vector3();
const delta = new THREE.Vector3();
const viewUp = new THREE.Vector3();

export function verticalCutawayBlocksHit(eye: THREE.Vector3, viewRotation: THREE.Quaternion,
  player: THREE.Vector3, direction: THREE.Vector3, near: number, distance: number): boolean {
  fragment.copy(direction).applyQuaternion(viewRotation).multiplyScalar(distance);
  const depth = -fragment.z;
  if (depth < near) return false;
  rayFocus.subVectors(player, eye).y += CENTER_Y;
  rayFocus.applyQuaternion(viewRotation);
  const focusDepth = -rayFocus.z;
  if (focusDepth <= 0.3) return true;
  viewUp.set(0, 1, 0).applyQuaternion(viewRotation);
  delta.subVectors(rayFocus, fragment);
  if (delta.dot(viewUp) >= CENTER_Y - FEET_CLEARANCE) return true;
  horizontal.copy(fragment).addScaledVector(viewUp, -fragment.dot(viewUp));
  if (depth >= focusDepth - Math.min(DEPTH_MARGIN, focusDepth * 0.3) && delta.dot(horizontal) <= 0) return true;
  const t = Math.max(depth / focusDepth, 0.01);
  // 在抖动过渡带仍把片元当作遮挡；只跳过完整挖空区。
  return depth > NEAR_RANGE.x &&
    Math.hypot((fragment.x / t - rayFocus.x) / HALF_W, (fragment.y / t - rayFocus.y) / HALF_H) > 0.75;
}

type Patchable = THREE.MeshStandardMaterial | THREE.MeshLambertMaterial | THREE.MeshPhongMaterial;

function patchable(m: THREE.Material): m is Patchable {
  return (m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshLambertMaterial || m instanceof THREE.MeshPhongMaterial)
    && !m.transparent && !(m as unknown as Record<symbol, boolean>)[PATCHED];
}

export function enableVerticalCutaway(root: THREE.Object3D, includeFeet = false): void {
  const materials = new Map<THREE.Material, THREE.Material>();
  const local = (m: THREE.Material): THREE.Material => {
    if (!patchable(m)) return m;
    let copy = materials.get(m);
    if (!copy) {
      copy = m.clone();
      VERTICAL_OCCLUDERS.add(copy);
      if (includeFeet) FEET_OCCLUDERS.add(copy);
      materials.set(m, copy);
    }
    return copy;
  };
  root.traverseVisible((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(local) : local(mesh.material);
  });
}

/**
 * 第三人称遮挡透视：相机和汐之间的不透明几何（只做美术、不挡相机的岩石 / 楼梯 / 门框等），在汐周围一块屏幕窗口里抖动挖空，
 * 汐和路线始终看得见。只挖比汐近 DEPTH_MARGIN、高于脚底 FEET_CLEARANCE 的片元，脚下和前方的路面不受影响；只在探索相机下生效。
 * 场景每帧 update；新加载的美术材质每 0.5 s 扫一次补上（`userData.noCutaway` 的物体及其子树跳过，如汐本身）。
 */
export class OcclusionCutaway {
  // 全局共用：材质可能跨场景缓存（如小屋提灯），patch 过的材质留在下一个场景里也读当前场景写的值
  private readonly focus = FOCUS;
  private readonly up = UP;
  private readonly params = PARAMS;
  private readonly root: THREE.Object3D;
  private sweep = Infinity;

  constructor(root: THREE.Object3D) {
    this.root = root;
  }

  get active(): boolean {
    return this.focus.z > 0;
  }

  reset(): void {
    this.focus.set(0, 0, 0);
  }

  update(dt: number, camera: THREE.Camera, player: THREE.Vector3, exploring: boolean): void {
    this.sweep += dt;
    if (this.sweep >= SWEEP_INTERVAL) {
      this.sweep = 0;
      this.patchTree(this.root);
    }
    if (!exploring) {
      this.reset();
      return;
    }
    camera.updateMatrixWorld();
    const view = camera.matrixWorldInverse;
    this.focus.copy(player).y += CENTER_Y;
    this.focus.applyMatrix4(view);
    this.focus.z = Math.max(0, -this.focus.z);
    this.up.set(0, 1, 0).transformDirection(view);
  }

  private patchTree(root: THREE.Object3D): void {
    const visit = (o: THREE.Object3D): void => {
      if (o.userData.noCutaway) return;
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if ((o as THREE.Mesh).isMesh && m) for (const mat of Array.isArray(m) ? m : [m]) if (patchable(mat)) this.patch(mat);
      for (const c of o.children) visit(c);
    };
    visit(root);
  }

  private patch(material: Patchable): void {
    (material as unknown as Record<symbol, boolean>)[PATCHED] = true;
    const vertical = VERTICAL_OCCLUDERS.has(material);
    const includeFeet = FEET_OCCLUDERS.has(material);
    const prev = material.onBeforeCompile.bind(material);
    // 默认 customProgramCacheKey 读的是 onBeforeCompile.toString()：替换之后就成了这里的包装函数，所有材质同 key，
    // TowerCutaway 等带自己 onBeforeCompile 的材质会复用普通程序。没自定义 key 时在替换前取下原函数源码
    const ownKey = Object.prototype.hasOwnProperty.call(material, 'customProgramCacheKey');
    const prevSrc = material.onBeforeCompile.toString();
    const boundKey = material.customProgramCacheKey.bind(material);
    const prevKey = ownKey ? boundKey : () => prevSrc;
    material.onBeforeCompile = (shader, renderer) => {
      prev(shader, renderer);
      shader.uniforms.cutFocus = { value: this.focus };
      shader.uniforms.cutUp = { value: this.up };
      shader.uniforms.cutParams = { value: includeFeet ? FEET_PARAMS : this.params };
      shader.uniforms.cutNearRange = { value: NEAR_RANGE };
      shader.fragmentShader = 'uniform vec3 cutFocus;\nuniform vec3 cutUp;\nuniform vec4 cutParams;\nuniform vec2 cutNearRange;\n' + shader.fragmentShader.replace('#include <clipping_planes_fragment>', `
        #include <clipping_planes_fragment>
        if (cutFocus.z > 0.3) {
          vec3 cutP = -vViewPosition;
          vec3 cutF = vec3(cutFocus.xy, -cutFocus.z);
          bool cutInFront = vViewPosition.z < cutFocus.z - min(cutParams.z, cutFocus.z * 0.3);
          ${vertical ? `
          // 门扇沿视线与汐的竖轴比较深度，不留地面余量。
          vec3 cutHorizontal = cutP - dot(cutP, cutUp) * cutUp;
          cutInFront = cutInFront || dot(cutF - cutP, cutHorizontal) > 0.0;` : ''}
          if (cutInFront && dot(cutP - cutF, cutUp) > -cutParams.w) {
            float cutT = max(vViewPosition.z / cutFocus.z, 0.01);
            vec2 cutO = (cutP.xy / cutT - cutFocus.xy) / cutParams.xy;
            float cutRim = smoothstep(0.75, 1.05, length(cutO));
            float cutGrain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
            if (cutRim < cutGrain) discard;
            // 贴着镜头的美术墙整面挡住画面，右键变焦也挖不开：不管窗口，整片渐隐挖掉（脚底以下的路面不挖）
            if (1.0 - smoothstep(cutNearRange.x, cutNearRange.y, vViewPosition.z) > cutGrain) discard;
          }
        }
      `);
    };
    material.customProgramCacheKey = () => `${prevKey()}|cutaway${vertical ? '-vertical' : ''}${includeFeet ? '-feet' : ''}`;
    material.needsUpdate = true;
  }
}
