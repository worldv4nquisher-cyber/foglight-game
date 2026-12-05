import type { SubtitleCue } from '@/ui/Subtitles';
import type { TextId } from '@/content/text';

/**
 * 第三章「沉钟屿」结尾演出时间轴数据：t = 0 = 顶层灯室亲手拉杆点灯那一帧。
 * 0:00–0:03.5   灯室暖琥珀光涌满菲涅尔透镜，主雾钟在风中余震一声
 * 0:03.5–0:14.0 暖光束扫过半沉环形礼拜堂：浓雾退开，水下与残拱间短暂浮现昔日完好礼拜堂屋顶、风灯石廊与出海渔船虚影
 * 0:14.0–0:22.5 镜头转望南方海雾：归岸岛与裂湾村两座灯塔的暖光同时在远处可见，三灯连成微弱稳定的光弧（「灯亮了。」）
 * 0:22.5–0:32.0 镜头缓缓转往北方外海：雾口裂开，露出浮冰与更孤高冷白的远塔剪影（「……还有最后几座。」）
 * 0:32.0–0:41.0 拉远收束并缓淡出至黑场 → 第三章结束页（「就算海那头什么都没有了，我也要把它们点亮。」）
 */
export const CH3_ENDING_ID = 'ch3-ending';

export const CH3_ENDING_T = Object.freeze({
  ignite: 0,
  bellEcho: 0.9,
  chapelVision: 3.5,
  fogOpen: 4.0,
  fogOpenFull: 12.5,
  ghostPeak: 8.5,
  ghostEnd: 13.8,
  threeLights: 14.0,
  litLine: 15.2,
  northIce: 22.5,
  lastFewLine: 24.0,
  pullBack: 32.0,
  evenIfEmptyLine: 32.6,
  fadeOut: 37.5,
  black: 41.0,
  end: 42.0,
});

/** 雾散后密度倍率 */
export const CH3_FOG_OPEN_K = 0.54;

export const CH3_ENDING_SUBTITLES: readonly SubtitleCue[] = Object.freeze([
  { at: CH3_ENDING_T.litLine, id: 'ch3.outro.lit' as TextId, duration: 4.2 },
  { at: CH3_ENDING_T.lastFewLine, id: 'ch3.outro.last_few' as TextId, duration: 5.0 },
  { at: CH3_ENDING_T.evenIfEmptyLine, id: 'ch3.outro.even_if_empty' as TextId, duration: 5.6 },
]);

export const CH3_ENDING_CUE_LIST = Object.freeze([
  ['bell_echo', CH3_ENDING_T.bellEcho],
  ['chapel_vision', CH3_ENDING_T.chapelVision],
  ['three_lights', CH3_ENDING_T.threeLights],
  ['north_ice', CH3_ENDING_T.northIce],
  ['pull_back', CH3_ENDING_T.pullBack],
  ['fade_out', CH3_ENDING_T.fadeOut],
] as const);

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, t: number): number => {
  const k = clamp01((t - a) / (b - a));
  return k * k * (3 - 2 * k);
};

/** 雾口进度 0–1（4 → 12.5 s） */
export const ch3FogOpenAt = (t: number): number => smooth(CH3_ENDING_T.fogOpen, CH3_ENDING_T.fogOpenFull, t);

/** 昔日礼拜堂与渔船虚影淡入淡出 0–1（4.5 → 8.5 → 13.8 s） */
export const ch3GhostOpacityAt = (t: number): number => {
  const fadeIn = smooth(CH3_ENDING_T.chapelVision + 1.0, CH3_ENDING_T.ghostPeak, t);
  const fadeOut = 1 - smooth(CH3_ENDING_T.ghostPeak + 1.2, CH3_ENDING_T.ghostEnd, t);
  return fadeIn * fadeOut;
};

/** 南方归岸岛 + 裂湾村两灯暖光显出进度 0–1（14.0 → 17.0 s） */
export const ch3SouthLightsAt = (t: number): number => smooth(CH3_ENDING_T.threeLights, CH3_ENDING_T.threeLights + 3.0, t);

/** 北方浮冰与孤高冷白远塔显出进度 0–1（22.5 → 26.5 s） */
export const ch3NorthTowerAt = (t: number): number => smooth(CH3_ENDING_T.northIce, CH3_ENDING_T.northIce + 4.0, t);

/** 黑场 0–1（37.5 → 41.0 s） */
export const ch3FadeAt = (t: number): number => smooth(CH3_ENDING_T.fadeOut, CH3_ENDING_T.black, t);
