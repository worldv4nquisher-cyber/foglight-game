/** 用短线段近似等功率曲线，允许快速切场时从当前值取消并重排。 */
export function crossfadeMusic(param: AudioParam, level: number, at: number, duration: number, incoming: boolean): void {
  const steps = 16;
  for (let i = 1; i < steps; ++i) {
    const t = i / steps;
    const angle = (incoming ? t : 1 - t) * Math.PI / 2;
    param.linearRampToValueAtTime(level * Math.sin(angle), at + t * duration);
  }
  param.linearRampToValueAtTime(incoming ? level : 0, at + duration);
}

const prepared = new WeakSet<AudioBuffer>();

/**
 * Vorbis 解码和设备重采样会在整曲循环处留下台阶。只在接缝两侧各约 0.18 ms
 * 做三次 Hermite 插值，匹配两端的振幅和斜率；不改变长度或双层相位。
 */
export function prepareMusicLoop(buffer: AudioBuffer): void {
  if (prepared.has(buffer)) return;
  prepared.add(buffer);
  const edge = Math.ceil(buffer.sampleRate * 0.00018);
  const span = 2 * edge + 1;
  if (buffer.length < span + 3) return;
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const x = buffer.getChannelData(channel);
    const left = x.length - edge - 1;
    const a = x[left]!;
    const b = x[edge]!;
    const da = (a - x[left - 1]!) * span;
    const db = (x[edge + 1]! - b) * span;
    for (let i = 1; i < span; ++i) {
      const t = i / span;
      const u = 1 - t;
      x[(left + i) % x.length] = (1 + 2 * t) * u * u * a + t * u * u * da
        + (1 + 2 * u) * t * t * b - t * t * u * db;
    }
  }
}
